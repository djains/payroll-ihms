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

  if (sessionId.length == 0) {
    for (NSHTTPCookie *cookie in [NSHTTPCookieStorage sharedHTTPCookieStorage].cookies) {
      if ([cookie.name isEqualToString:@"sessionid"] && cookie.value.length > 0) {
        sessionId = cookie.value;
        IHMSStoreSessionId(sessionId);
        break;
      }
    }
  }

  if (csrfToken.length == 0) {
    for (NSHTTPCookie *cookie in [NSHTTPCookieStorage sharedHTTPCookieStorage].cookies) {
      if ([cookie.name isEqualToString:@"csrftoken"] && cookie.value.length > 0) {
        csrfToken = cookie.value;
        IHMSStoreCsrfToken(csrfToken);
        break;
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

@interface IHMSCookieProtocol : NSURLProtocol <NSURLSessionDataDelegate>
@property (nonatomic, strong) NSURLSession *internalSession;
@property (nonatomic, strong) NSURLSessionDataTask *dataTask;
@end

@implementation IHMSCookieProtocol

+ (BOOL)canInitWithRequest:(NSURLRequest *)request {
  if ([NSURLProtocol propertyForKey:kIHMSHandledKey inRequest:request] != nil) {
    return NO;
  }
  NSString *host = request.URL.host.lowercaseString;
  if (host.length == 0) {
    return NO;
  }
  return [host containsString:@"coreal.in"];
}

+ (NSURLRequest *)canonicalRequestForRequest:(NSURLRequest *)request {
  return request;
}

- (void)startLoading {
  NSMutableURLRequest *mutableRequest = [self.request mutableCopy];
  [NSURLProtocol setProperty:@YES forKey:kIHMSHandledKey inRequest:mutableRequest];

  NSString *existingCookie = [mutableRequest valueForHTTPHeaderField:@"Cookie"];
  NSString *combinedCookie = IHMSBuildCookieHeader(existingCookie);
  if (combinedCookie.length > 0) {
    [mutableRequest setValue:combinedCookie forHTTPHeaderField:@"Cookie"];
  }

  NSURLSessionConfiguration *config = [NSURLSessionConfiguration ephemeralSessionConfiguration];
  config.HTTPShouldSetCookies = NO;
  config.URLCache = nil;
  config.requestCachePolicy = NSURLRequestReloadIgnoringLocalCacheData;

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
  if ([response isKindOfClass:[NSHTTPURLResponse class]]) {
    NSHTTPURLResponse *httpResponse = (NSHTTPURLResponse *)response;
    NSDictionary *headers = httpResponse.allHeaderFields;

    // Extract Set-Cookie directly from raw HTTP headers (unstripped at NSURLProtocol layer)
    for (id rawKey in headers) {
      if (![rawKey isKindOfClass:[NSString class]]) continue;
      NSString *key = (NSString *)rawKey;
      if ([key.lowercaseString isEqualToString:@"set-cookie"]) {
        NSString *setCookieVal = [NSString stringWithFormat:@"%@", headers[rawKey]];
        NSString *sid = IHMSExtractCookieValue(setCookieVal, @"sessionid");
        if (sid.length > 0) {
          IHMSStoreSessionId(sid);
          NSLog(@"[IHMSCookieProtocol] Captured sessionid from response (%@)", response.URL.path);
        }
        NSString *csrf = IHMSExtractCookieValue(setCookieVal, @"csrftoken");
        if (csrf.length > 0) {
          IHMSStoreCsrfToken(csrf);
        }

        // Also sync to shared HTTPCookieStorage for WebViews / other consumers
        if (response.URL) {
          NSArray<NSHTTPCookie *> *parsedCookies = [NSHTTPCookie cookiesWithResponseHeaderFields:@{@"Set-Cookie": setCookieVal} forURL:response.URL];
          for (NSHTTPCookie *cookie in parsedCookies) {
            [[NSHTTPCookieStorage sharedHTTPCookieStorage] setCookie:cookie];
          }
        }
      }
    }

    if ([response.URL.path containsString:@"/api/auth/logout"]) {
      IHMSStoreSessionId(nil);
      NSLog(@"[IHMSCookieProtocol] Cleared sessionid on logout");
    }
  }

  [self.client URLProtocol:self didReceiveResponse:response cacheStoragePolicy:NSURLCacheStorageNotAllowed];
  completionHandler(NSURLSessionResponseAllow);
}

- (void)URLSession:(NSURLSession *)session dataTask:(NSURLSessionDataTask *)dataTask didReceiveData:(NSData *)data {
  [self.client URLProtocol:self didLoadData:data];
}

- (void)URLSession:(NSURLSession *)session task:(NSURLSessionTask *)task didCompleteWithError:(NSError *)error {
  if (error) {
    [self.client URLProtocol:self didFailWithError:error];
  } else {
    [self.client URLProtocolDidFinishLoading:self];
  }
  [self.internalSession finishTasksAndInvalidate];
  self.internalSession = nil;
}

- (void)URLSession:(NSURLSession *)session
                          task:(NSURLSessionTask *)task
    willPerformHTTPRedirection:(NSHTTPURLResponse *)response
                    newRequest:(NSURLRequest *)request
             completionHandler:(void (^)(NSURLRequest * _Nullable))completionHandler {
  NSMutableURLRequest *redirectRequest = [request mutableCopy];
  NSString *combinedCookie = IHMSBuildCookieHeader([redirectRequest valueForHTTPHeaderField:@"Cookie"]);
  if (combinedCookie.length > 0) {
    [redirectRequest setValue:combinedCookie forHTTPHeaderField:@"Cookie"];
  }
  completionHandler(redirectRequest);
}

@end

@interface IHMSSessionCookieLoader : NSObject
@end

@implementation IHMSSessionCookieLoader

+ (void)load {
  IHMSInitCookieState();

  // 1. Register IHMSCookieProtocol into React Native's NSURLSessionConfiguration
  RCTSetCustomNSURLSessionConfigurationProvider(^NSURLSessionConfiguration * _Nullable{
    NSURLSessionConfiguration *config = [NSURLSessionConfiguration defaultSessionConfiguration];
    config.HTTPShouldSetCookies = YES;
    config.HTTPCookieAcceptPolicy = NSHTTPCookieAcceptPolicyAlways;
    config.HTTPCookieStorage = [NSHTTPCookieStorage sharedHTTPCookieStorage];

    NSMutableArray<Class> *protocols = [NSMutableArray arrayWithObject:[IHMSCookieProtocol class]];
    if (config.protocolClasses.count > 0) {
      [protocols addObjectsFromArray:config.protocolClasses];
    }
    config.protocolClasses = protocols;
    return config;
  });

  // 2. Also register HTTP request interceptor as a secondary belt-and-suspenders guard
  RCTSetCustomHTTPRequestInterceptor(^NSURLRequest * _Nullable(NSURLRequest *request) {
    NSString *host = request.URL.host.lowercaseString;
    if (![host containsString:@"coreal.in"]) {
      return request;
    }
    NSString *existing = [request valueForHTTPHeaderField:@"Cookie"];
    if (existing.length > 0 && [existing containsString:@"sessionid="]) {
      return request;
    }
    NSString *combined = IHMSBuildCookieHeader(existing);
    if (combined.length == 0) {
      return request;
    }
    NSMutableURLRequest *mutableRequest = [request mutableCopy];
    [mutableRequest setValue:combined forHTTPHeaderField:@"Cookie"];
    return mutableRequest;
  });

  NSLog(@"[IHMSSessionCookieLoader] Registered IHMSCookieProtocol + RCTSetCustomHTTPRequestInterceptor");
}

@end
