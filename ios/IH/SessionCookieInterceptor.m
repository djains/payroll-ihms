#import <Foundation/Foundation.h>
#import <React/RCTHTTPRequestHandler.h>

static NSString *const kIHMSHandledKey = @"IHMSCookieProtocolHandled";
static NSString *const kIHMSSessionDefaultsKey = @"ihms_sessionid";
static NSString *const kIHMSCsrfDefaultsKey = @"ihms_csrftoken";

static NSString *sActiveSessionId = nil;
static NSString *sActiveCsrfToken = nil;
static NSObject *sCookieLock = nil;

static void IHMSInitCookieState(void) {
  static dispatch_once_t onceToken;
  dispatch_once(&onceToken, ^{
    sCookieLock = [NSObject new];
    NSUserDefaults *defaults = [NSUserDefaults standardUserDefaults];
    NSString *savedSession = [defaults stringForKey:kIHMSSessionDefaultsKey];
    if (savedSession.length > 0) {
      sActiveSessionId = savedSession;
    }
    NSString *savedCsrf = [defaults stringForKey:kIHMSCsrfDefaultsKey];
    if (savedCsrf.length > 0) {
      sActiveCsrfToken = savedCsrf;
    }
  });
}

static NSString *IHMSExtractCookieValue(NSString *headerValue, NSString *cookieName) {
  if (headerValue.length == 0 || cookieName.length == 0) {
    return nil;
  }
  NSString *pattern = [NSString stringWithFormat:@"(?:^|[;,\\s])%@=([^;\\s,]+)", cookieName];
  NSRegularExpression *regex = [NSRegularExpression regularExpressionWithPattern:pattern options:0 error:nil];
  NSTextCheckingResult *match = [regex firstMatchInString:headerValue options:0 range:NSMakeRange(0, headerValue.length)];
  if (match && match.numberOfRanges > 1) {
    NSRange valueRange = [match rangeAtIndex:1];
    if (valueRange.location != NSNotFound && valueRange.length > 0) {
      return [headerValue substringWithRange:valueRange];
    }
  }
  return nil;
}

static void IHMSStoreSessionId(NSString *sessionId) {
  IHMSInitCookieState();
  @synchronized (sCookieLock) {
    sActiveSessionId = [sessionId copy];
    NSUserDefaults *defaults = [NSUserDefaults standardUserDefaults];
    if (sessionId.length > 0) {
      [defaults setObject:sessionId forKey:kIHMSSessionDefaultsKey];
    } else {
      [defaults removeObjectForKey:kIHMSSessionDefaultsKey];
    }
    [defaults synchronize];
  }
}

static void IHMSStoreCsrfToken(NSString *csrfToken) {
  IHMSInitCookieState();
  @synchronized (sCookieLock) {
    sActiveCsrfToken = [csrfToken copy];
    NSUserDefaults *defaults = [NSUserDefaults standardUserDefaults];
    if (csrfToken.length > 0) {
      [defaults setObject:csrfToken forKey:kIHMSCsrfDefaultsKey];
    } else {
      [defaults removeObjectForKey:kIHMSCsrfDefaultsKey];
    }
    [defaults synchronize];
  }
}

static NSString *IHMSBuildCookieHeader(NSString *existingCookie) {
  IHMSInitCookieState();
  NSString *sessionId = nil;
  NSString *csrfToken = nil;

  @synchronized (sCookieLock) {
    sessionId = sActiveSessionId;
    csrfToken = sActiveCsrfToken;
    if (sessionId.length == 0) {
      sessionId = [[NSUserDefaults standardUserDefaults] stringForKey:kIHMSSessionDefaultsKey];
      if (sessionId.length > 0) {
        sActiveSessionId = sessionId;
      }
    }
    if (csrfToken.length == 0) {
      csrfToken = [[NSUserDefaults standardUserDefaults] stringForKey:kIHMSCsrfDefaultsKey];
      if (csrfToken.length > 0) {
        sActiveCsrfToken = csrfToken;
      }
    }
  }

  NSMutableArray<NSString *> *parts = [NSMutableArray array];
  if (existingCookie.length > 0) {
    [parts addObject:existingCookie];
  }
  if (sessionId.length > 0 && (!existingCookie || ![existingCookie containsString:@"sessionid="])) {
    [parts addObject:[NSString stringWithFormat:@"sessionid=%@", sessionId]];
  }
  if (csrfToken.length > 0 && (!existingCookie || ![existingCookie containsString:@"csrftoken="])) {
    [parts addObject:[NSString stringWithFormat:@"csrftoken=%@", csrfToken]];
  }

  return parts.count > 0 ? [parts componentsJoinedByString:@"; "] : nil;
}

/**
 * Protocol dedicated exclusively to intercepting POST /api/auth/login/.
 * Extracts Set-Cookie unstripped at the protocol level, and appends `session_cookie`
 * and `sessionid` into the JSON payload returned to React Native JavaScript.
 */
@interface IHMSCookieProtocol : NSURLProtocol <NSURLSessionDataDelegate>
@property (nonatomic, strong) NSURLSession *internalSession;
@property (nonatomic, strong) NSURLSessionDataTask *dataTask;
@property (nonatomic, strong) NSURLResponse *receivedResponse;
@property (nonatomic, strong) NSMutableData *receivedData;
@end

@implementation IHMSCookieProtocol

+ (BOOL)canInitWithRequest:(NSURLRequest *)request {
  if ([NSURLProtocol propertyForKey:kIHMSHandledKey inRequest:request] != nil) {
    return NO;
  }
  NSString *path = request.URL.path.lowercaseString;
  return [path containsString:@"/api/auth/login"];
}

+ (NSURLRequest *)canonicalRequestForRequest:(NSURLRequest *)request {
  return request;
}

- (void)startLoading {
  NSMutableURLRequest *mutableRequest = [self.request mutableCopy];
  [NSURLProtocol setProperty:@YES forKey:kIHMSHandledKey inRequest:mutableRequest];

  self.receivedData = [NSMutableData new];
  NSLog(@"[IHMSCookieProtocol] Intercepting login request: %@ %@", mutableRequest.HTTPMethod, mutableRequest.URL.absoluteString);

  NSURLSessionConfiguration *config = [NSURLSessionConfiguration ephemeralSessionConfiguration];
  config.HTTPShouldSetCookies = YES;
  config.HTTPCookieAcceptPolicy = NSHTTPCookieAcceptPolicyAlways;
  config.HTTPCookieStorage = [NSHTTPCookieStorage sharedHTTPCookieStorage];

  self.internalSession = [NSURLSession sessionWithConfiguration:config delegate:self delegateQueue:nil];
  self.dataTask = [self.internalSession dataTaskWithRequest:mutableRequest];
  [self.dataTask resume];
}

- (void)stopLoading {
  [self.dataTask cancel];
  self.dataTask = nil;
  [self.internalSession invalidateAndCancel];
  self.internalSession = nil;
}

#pragma mark - NSURLSessionDataDelegate

- (void)URLSession:(NSURLSession *)session
          dataTask:(NSURLSessionDataTask *)dataTask
didReceiveResponse:(NSURLResponse *)response
 completionHandler:(void (^)(NSURLSessionResponseDisposition))completionHandler {
  self.receivedResponse = response;
  completionHandler(NSURLSessionResponseAllow);
}

- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)dataTask didReceiveData:(NSData *)data {
  if (data) {
    [self.receivedData appendData:data];
  }
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
  if (error) {
    NSLog(@"[IHMSCookieProtocol] Login request error: %@", error.localizedDescription);
    if (self.receivedResponse) {
      [self.client URLProtocol:self didReceiveResponse:self.receivedResponse cacheStoragePolicy:NSURLCacheStorageNotAllowed];
    }
    if (self.receivedData.length > 0) {
      [self.client URLProtocol:self didLoadData:self.receivedData];
    }
    [self.client URLProtocol:self didFailWithError:error];
    [self.internalSession finishTasksAndInvalidate];
    self.internalSession = nil;
    return;
  }

  NSData *finalData = self.receivedData;

  if ([self.receivedResponse isKindOfClass:[NSHTTPURLResponse class]]) {
    NSHTTPURLResponse *httpResponse = (NSHTTPURLResponse *)self.receivedResponse;
    NSDictionary *headers = httpResponse.allHeaderFields;

    NSString *capturedSessionId = nil;
    NSString *capturedCsrfToken = nil;

    for (id rawKey in headers) {
      if (![rawKey isKindOfClass:[NSString class]]) continue;
      NSString *key = (NSString *)rawKey;
      if ([key.lowercaseString isEqualToString:@"set-cookie"]) {
        NSString *setCookieVal = [NSString stringWithFormat:@"%@", headers[rawKey]];
        NSString *sid = IHMSExtractCookieValue(setCookieVal, @"sessionid");
        if (sid.length > 0) {
          capturedSessionId = sid;
        }
        NSString *csrf = IHMSExtractCookieValue(setCookieVal, @"csrftoken");
        if (csrf.length > 0) {
          capturedCsrfToken = csrf;
        }
      }
    }

    NSLog(@"[IHMSCookieProtocol] Login HTTP %ld | sessionid_found=%@ | csrftoken_found=%@",
          (long)httpResponse.statusCode,
          capturedSessionId.length > 0 ? @"YES" : @"NO",
          capturedCsrfToken.length > 0 ? @"YES" : @"NO");

    if (httpResponse.statusCode == 200 && capturedSessionId.length > 0) {
      IHMSStoreSessionId(capturedSessionId);
      if (capturedCsrfToken.length > 0) {
        IHMSStoreCsrfToken(capturedCsrfToken);
      }

      // Inject session_cookie and sessionid directly into the JSON response body
      if (self.receivedData.length > 0) {
        NSError *jsonErr = nil;
        id jsonObj = [NSJSONSerialization JSONObjectWithData:self.receivedData options:NSJSONReadingMutableContainers error:&jsonErr];
        if (!jsonErr && [jsonObj isKindOfClass:[NSMutableDictionary class]]) {
          NSMutableDictionary *dict = (NSMutableDictionary *)jsonObj;
          dict[@"session_cookie"] = [NSString stringWithFormat:@"sessionid=%@", capturedSessionId];
          dict[@"sessionid"] = capturedSessionId;
          if (capturedCsrfToken.length > 0) {
            dict[@"csrf_token"] = capturedCsrfToken;
          }
          NSData *modifiedData = [NSJSONSerialization dataWithJSONObject:dict options:0 error:nil];
          if (modifiedData) {
            finalData = modifiedData;
            NSLog(@"[IHMSCookieProtocol] Injected session_cookie into login JSON (len=%lu)", (unsigned long)capturedSessionId.length);
          }
        } else {
          NSLog(@"[IHMSCookieProtocol] Failed to parse login JSON: %@", jsonErr.localizedDescription);
        }
      }
    }
  }

  [self.client URLProtocol:self didReceiveResponse:self.receivedResponse cacheStoragePolicy:NSURLCacheStorageNotAllowed];
  if (finalData.length > 0) {
    [self.client URLProtocol:self didLoadData:finalData];
  }
  [self.client URLProtocolDidFinishLoading:self];

  [self.internalSession finishTasksAndInvalidate];
  self.internalSession = nil;
}

@end

@interface IHMSSessionCookieLoader : NSObject
@end

@implementation IHMSSessionCookieLoader

+ (void)load {
  IHMSInitCookieState();

  // 1. Register IHMSCookieProtocol and disable CFNetwork automatic cookie overriding
  // on the main React Native NSURLSession so manual Cookie headers are sent verbatim.
  RCTSetCustomNSURLSessionConfigurationProvider(^NSURLSessionConfiguration * _Nullable{
    NSURLSessionConfiguration *config = [NSURLSessionConfiguration defaultSessionConfiguration];
    config.HTTPShouldSetCookies = NO;
    config.HTTPCookieStorage = nil;

    NSMutableArray<Class> *protocols = [NSMutableArray arrayWithObject:[IHMSCookieProtocol class]];
    if (config.protocolClasses.count > 0) {
      [protocols addObjectsFromArray:config.protocolClasses];
    }
    config.protocolClasses = protocols;
    return config;
  });

  // 2. Register HTTP request interceptor: attach Cookie header & set HTTPShouldHandleCookies = NO
  // so Apple CFNetwork never strips or overwrites our Cookie header.
  RCTSetCustomHTTPRequestInterceptor(^NSURLRequest * _Nullable(NSURLRequest *request) {
    NSString *host = request.URL.host.lowercaseString;
    if (![host containsString:@"coreal.in"]) {
      return request;
    }

    NSString *path = request.URL.path ?: @"";
    if ([path.lowercaseString containsString:@"/api/auth/logout"]) {
      IHMSStoreSessionId(nil);
      NSLog(@"[IHMSInterceptor] Cleared stored sessionid on logout");
      return request;
    }

    NSString *existing = [request valueForHTTPHeaderField:@"Cookie"];
    NSString *combined = IHMSBuildCookieHeader(existing);

    NSMutableURLRequest *mutableRequest = [request mutableCopy];
    mutableRequest.HTTPShouldHandleCookies = NO;

    if (combined.length > 0) {
      [mutableRequest setValue:combined forHTTPHeaderField:@"Cookie"];
      NSLog(@"[IHMSInterceptor] %@ %@ -> Cookie attached (len=%lu, HTTPShouldHandleCookies=NO)",
            request.HTTPMethod, path, (unsigned long)combined.length);
    } else {
      NSLog(@"[IHMSInterceptor] %@ %@ -> NO sessionid cookie available", request.HTTPMethod, path);
    }
    return mutableRequest;
  });

  NSLog(@"[IHMSSessionCookieLoader] Registered IHMSCookieProtocol + RCTSetCustomHTTPRequestInterceptor (HTTPShouldSetCookies=NO)");
}

@end
