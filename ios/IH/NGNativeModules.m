//
//  NGNativeModules.m
//  NG Global - iOS counterparts of the Android native modules.
//
//  LiveLocationModule : accurate GPS for punch (with simulated-location flag), stable device id,
//                       location / camera permission status and requests.
//  PrintPdfModule     : print / "Save to Files" for salary slip HTML and backend PDF data.
//
//  Method names and result shapes match android/app/src/main/java/com/ngglobal/*.kt so the
//  JavaScript code can use the same calls on both platforms.
//

#import <AVFoundation/AVFoundation.h>
#import <CoreLocation/CoreLocation.h>
#import <Security/Security.h>
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>

static NSString *const NGGpsFixEvent = @"GpsFixUpdate";
static const NSTimeInterval NGCachedFixMaxAge = 30.0;      // seconds
static const CLLocationAccuracy NGCachedFixMaxAccuracy = 50.0; // metres

static UIWindow *NGKeyWindow(void)
{
  for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
    if (![scene isKindOfClass:[UIWindowScene class]]) {
      continue;
    }
    for (UIWindow *window in ((UIWindowScene *)scene).windows) {
      if (window.isKeyWindow) {
        return window;
      }
    }
  }
  for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
    if ([scene isKindOfClass:[UIWindowScene class]]) {
      UIWindow *first = ((UIWindowScene *)scene).windows.firstObject;
      if (first) {
        return first;
      }
    }
  }
  return nil;
}

#pragma mark - LiveLocationModule

@interface LiveLocationModule : RCTEventEmitter <RCTBridgeModule, CLLocationManagerDelegate>
@end

@implementation LiveLocationModule {
  CLLocationManager *_manager;
  BOOL _hasListeners;

  RCTPromiseResolveBlock _fixResolve;
  RCTPromiseRejectBlock _fixReject;
  CLLocation *_bestFix;
  CLLocationAccuracy _targetAccuracy;
  NSTimer *_fixTimer;

  NSMutableArray<RCTPromiseResolveBlock> *_authResolvers;

  BOOL _isShiftTracking;
  NSString *_trackEmpCode;
  NSString *_trackEmpName;
  NSString *_trackCompCode;
  NSString *_trackBaseUrl;
  NSString *_trackApiKey;
  NSString *_trackUnitLabel;
  double _trackUnitLat;
  double _trackUnitLon;
  double _trackUnitRadius;
  NSDate *_trackLastSentAt;
  NSDate *_trackLastSiteLeaveAt;
}

RCT_EXPORT_MODULE(LiveLocationModule);

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

- (instancetype)init
{
  if (self = [super init]) {
    _authResolvers = [NSMutableArray new];
  }
  return self;
}

- (CLLocationManager *)manager
{
  if (!_manager) {
    _manager = [CLLocationManager new];
    _manager.delegate = self;
    _manager.desiredAccuracy = kCLLocationAccuracyBest;
    _manager.distanceFilter = kCLDistanceFilterNone;
  }
  return _manager;
}

- (NSArray<NSString *> *)supportedEvents
{
  return @[ NGGpsFixEvent ];
}

- (void)startObserving
{
  _hasListeners = YES;
}

- (void)stopObserving
{
  _hasListeners = NO;
}

#pragma mark Helpers

- (CLAuthorizationStatus)authStatus
{
  return self.manager.authorizationStatus;
}

- (BOOL)hasLocationPermission
{
  CLAuthorizationStatus s = [self authStatus];
  return s == kCLAuthorizationStatusAuthorizedWhenInUse || s == kCLAuthorizationStatusAuthorizedAlways;
}

- (NSString *)locationStatusString
{
  switch ([self authStatus]) {
    case kCLAuthorizationStatusAuthorizedAlways:
    case kCLAuthorizationStatusAuthorizedWhenInUse:
      return @"granted";
    case kCLAuthorizationStatusNotDetermined:
      return @"undetermined";
    default:
      return @"denied";
  }
}

- (NSString *)cameraStatusString
{
  switch ([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo]) {
    case AVAuthorizationStatusAuthorized:
      return @"granted";
    case AVAuthorizationStatusNotDetermined:
      return @"undetermined";
    default:
      return @"denied";
  }
}

- (BOOL)isMock:(CLLocation *)location
{
  if (@available(iOS 15.0, *)) {
    CLLocationSourceInformation *info = location.sourceInformation;
    if (info && info.isSimulatedBySoftware) {
      return YES;
    }
  }
  return NO;
}

- (BOOL)isUsable:(CLLocation *)location
{
  return location != nil && location.horizontalAccuracy >= 0;
}

- (BOOL)location:(CLLocation *)candidate isBetterThan:(CLLocation *)current
{
  if (![self isUsable:candidate]) {
    return NO;
  }
  if (current == nil) {
    return YES;
  }
  return candidate.horizontalAccuracy <= current.horizontalAccuracy;
}

- (NSDictionary *)mapForFix:(CLLocation *)location final:(BOOL)isFinal source:(NSString *)source
{
  return @{
    @"latitude" : @(location.coordinate.latitude),
    @"longitude" : @(location.coordinate.longitude),
    @"accuracy" : @(location.horizontalAccuracy),
    @"isMock" : @([self isMock:location]),
    @"final" : @(isFinal),
    @"source" : source ?: @"gps",
    @"time" : @((long long)(location.timestamp.timeIntervalSince1970 * 1000.0)),
  };
}

- (void)emitFix:(CLLocation *)location final:(BOOL)isFinal source:(NSString *)source
{
  if (!_hasListeners || location == nil) {
    return;
  }
  @try {
    [self sendEventWithName:NGGpsFixEvent body:[self mapForFix:location final:isFinal source:source]];
  } @catch (NSException *e) {
    // Events are best-effort; the promise still delivers the final fix.
  }
}

- (void)finishAccurateFix
{
  [_fixTimer invalidate];
  _fixTimer = nil;
  [self.manager stopUpdatingLocation];

  RCTPromiseResolveBlock resolve = _fixResolve;
  RCTPromiseRejectBlock reject = _fixReject;
  CLLocation *best = _bestFix;
  _fixResolve = nil;
  _fixReject = nil;
  _bestFix = nil;

  if (resolve == nil) {
    return;
  }
  if (best != nil) {
    [self emitFix:best final:YES source:@"final"];
    resolve([self mapForFix:best final:YES source:@"final"]);
  } else if (![self hasLocationPermission]) {
    reject(@"NO_PERMISSION", @"Location permission not granted", nil);
  } else {
    reject(@"NO_FIX", @"Could not get a GPS fix. Please check that Location Services are ON.", nil);
  }
}

#pragma mark Location API (same as Android)

RCT_EXPORT_METHOD(getAccurateLocation:(double)targetAccuracy
                  maxWaitMs:(double)maxWaitMs
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (![self hasLocationPermission]) {
    reject(@"NO_PERMISSION", @"Location permission not granted", nil);
    return;
  }
  // A newer request replaces the older one (the older promise gets the best fix so far).
  [self finishAccurateFix];

  _fixResolve = resolve;
  _fixReject = reject;
  _bestFix = nil;
  _targetAccuracy = MAX(5.0, targetAccuracy);
  double waitSeconds = MIN(MAX(maxWaitMs, 3000.0), 60000.0) / 1000.0;

  CLLocation *cached = self.manager.location;
  if ([self isUsable:cached] && ![self isMock:cached] &&
      -cached.timestamp.timeIntervalSinceNow <= NGCachedFixMaxAge &&
      cached.horizontalAccuracy <= NGCachedFixMaxAccuracy) {
    _bestFix = cached;
    [self emitFix:cached final:NO source:@"cache"];
  }

  self.manager.desiredAccuracy = kCLLocationAccuracyBest;
  [self.manager startUpdatingLocation];

  __weak LiveLocationModule *weakSelf = self;
  _fixTimer = [NSTimer scheduledTimerWithTimeInterval:waitSeconds
                                              repeats:NO
                                                block:^(NSTimer *_Nonnull timer) {
                                                  [weakSelf finishAccurateFix];
                                                }];
}

RCT_EXPORT_METHOD(cancelAccurateLocation)
{
  [self finishAccurateFix];
}

  RCT_EXPORT_METHOD(startTracking:(NSString *)empCode
                  empName:(NSString *)empName
                  compCode:(NSString *)compCode
                  baseUrl:(NSString *)baseUrl
                  apiKey:(NSString *)apiKey
                  unitLabel:(NSString *)unitLabel
                  unitLat:(double)unitLat
                  unitLon:(double)unitLon
                  radius:(double)radius
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
  {
    dispatch_async(dispatch_get_main_queue(), ^{
      NSArray *bgModes = [[NSBundle mainBundle] objectForInfoDictionaryKey:@"UIBackgroundModes"];
      if ([bgModes isKindOfClass:[NSArray class]] && [bgModes containsObject:@"location"]) {
        self.manager.allowsBackgroundLocationUpdates = YES;
        self.manager.showsBackgroundLocationIndicator = YES;
      }
      self.manager.pausesLocationUpdatesAutomatically = NO;
      self.manager.desiredAccuracy = kCLLocationAccuracyBest;
      self.manager.distanceFilter = 25;
      _isShiftTracking = YES;
      _trackEmpCode = [empCode copy] ?: @"";
      _trackEmpName = [empName copy] ?: _trackEmpCode;
      _trackCompCode = [compCode copy] ?: @"";
      _trackBaseUrl = [baseUrl copy] ?: @"";
      _trackApiKey = [apiKey copy] ?: @"";
      _trackUnitLabel = [unitLabel copy] ?: @"Assigned Site";
      _trackUnitLat = unitLat;
      _trackUnitLon = unitLon;
      _trackUnitRadius = radius;
      _trackLastSentAt = nil;
      _trackLastSiteLeaveAt = nil;
      [self.manager startUpdatingLocation];
      resolve(@YES);
    });
  }

  RCT_EXPORT_METHOD(warmUpLocation)
{
  if (![self hasLocationPermission] || _fixResolve != nil) {
    return;
  }
  [self.manager requestLocation];
}

  RCT_EXPORT_METHOD(stopTracking:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
  {
    dispatch_async(dispatch_get_main_queue(), ^{
      _isShiftTracking = NO;
      [self.manager stopUpdatingLocation];
      if (resolve) resolve(@YES);
    });
  }

  RCT_EXPORT_METHOD(isGpsEnabled:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    BOOL enabled = [CLLocationManager locationServicesEnabled];
    resolve(@(enabled));
  });
}

#pragma mark Permissions (iOS only)

RCT_EXPORT_METHOD(getPermissionStatus:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  resolve(@{
    @"location" : [self locationStatusString],
    @"camera" : [self cameraStatusString],
  });
}

RCT_EXPORT_METHOD(requestLocationPermission:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  CLAuthorizationStatus status = [self authStatus];
  if (status == kCLAuthorizationStatusAuthorizedAlways || status == kCLAuthorizationStatusDenied || status == kCLAuthorizationStatusRestricted) {
    resolve([self locationStatusString]);
    return;
  }
  [_authResolvers addObject:resolve];
  if (status == kCLAuthorizationStatusAuthorizedWhenInUse) {
    [self.manager requestAlwaysAuthorization];
  } else {
    [self.manager requestWhenInUseAuthorization];
  }
}

RCT_EXPORT_METHOD(requestCameraPermission:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  if ([AVCaptureDevice authorizationStatusForMediaType:AVMediaTypeVideo] != AVAuthorizationStatusNotDetermined) {
    resolve([self cameraStatusString]);
    return;
  }
  [AVCaptureDevice requestAccessForMediaType:AVMediaTypeVideo
                           completionHandler:^(BOOL granted) {
                             resolve(granted ? @"granted" : @"denied");
                           }];
}

#pragma mark Device id

// Stable per-install-and-reinstall id: identifierForVendor saved once in the Keychain
// (Keychain items survive app deletion, so the device lock keeps working after a reinstall).
RCT_EXPORT_METHOD(getDeviceId:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *service = @"com.ngglobal.deviceid";
  NSString *account = @"device_id";

  NSDictionary *query = @{
    (__bridge id)kSecClass : (__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService : service,
    (__bridge id)kSecAttrAccount : account,
    (__bridge id)kSecReturnData : @YES,
    (__bridge id)kSecMatchLimit : (__bridge id)kSecMatchLimitOne,
  };
  CFTypeRef result = NULL;
  OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &result);
  if (status == errSecSuccess && result != NULL) {
    NSData *data = (__bridge_transfer NSData *)result;
    NSString *stored = [[NSString alloc] initWithData:data encoding:NSUTF8StringEncoding];
    if (stored.length > 0) {
      resolve(stored);
      return;
    }
  }

  NSString *newId = UIDevice.currentDevice.identifierForVendor.UUIDString ?: [NSUUID UUID].UUIDString;
  NSString *deviceId = [@"ios-" stringByAppendingString:newId.lowercaseString];
  NSDictionary *add = @{
    (__bridge id)kSecClass : (__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService : service,
    (__bridge id)kSecAttrAccount : account,
    (__bridge id)kSecValueData : [deviceId dataUsingEncoding:NSUTF8StringEncoding],
    (__bridge id)kSecAttrAccessible : (__bridge id)kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
  };
  SecItemDelete((__bridge CFDictionaryRef) @{
    (__bridge id)kSecClass : (__bridge id)kSecClassGenericPassword,
    (__bridge id)kSecAttrService : service,
    (__bridge id)kSecAttrAccount : account,
  });
  SecItemAdd((__bridge CFDictionaryRef)add, NULL);
  resolve(deviceId);
}

#pragma mark CLLocationManagerDelegate

- (void)locationManagerDidChangeAuthorization:(CLLocationManager *)manager
{
  if ([self authStatus] == kCLAuthorizationStatusNotDetermined || _authResolvers.count == 0) {
    return;
  }
  NSString *status = [self locationStatusString];
  NSArray<RCTPromiseResolveBlock> *pending = [_authResolvers copy];
  [_authResolvers removeAllObjects];
  for (RCTPromiseResolveBlock r in pending) {
    r(status);
  }
}

- (void)locationManager:(CLLocationManager *)manager didUpdateLocations:(NSArray<CLLocation *> *)locations
{
  CLLocation *latest = locations.lastObject;
  if (latest && _isShiftTracking) {
    if (!_trackLastSentAt || -[_trackLastSentAt timeIntervalSinceNow] >= 60.0) {
      _trackLastSentAt = [NSDate date];
      NSString *emp = _trackEmpCode ?: @"";
      NSString *base = _trackBaseUrl ?: @"";
      NSString *key = _trackApiKey ?: @"";
      if (emp.length > 0 && base.length > 0) {
        NSURL *url = [NSURL URLWithString:[NSString stringWithFormat:@"%@/api/attendance/tracking/location/", [base stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"/"]]]];
        if (url) {
          NSMutableURLRequest *req = [NSMutableURLRequest requestWithURL:url];
          req.HTTPMethod = @"POST";
          [req setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
          if (key.length > 0) {
            [req setValue:key forHTTPHeaderField:@"X-API-Key"];
          }
          NSISO8601DateFormatter *iso = [NSISO8601DateFormatter new];
          NSDictionary *body = @{
            @"emp_code": emp,
            @"latitude": @(latest.coordinate.latitude),
            @"longitude": @(latest.coordinate.longitude),
            @"accuracy": @(latest.horizontalAccuracy),
            @"recorded_at": [iso stringFromDate:latest.timestamp ?: [NSDate date]],
          };
          req.HTTPBody = [NSJSONSerialization dataWithJSONObject:body options:0 error:nil];
          [[[NSURLSession sharedSession] dataTaskWithRequest:req] resume];
        }
        // Native background site-leave alert (matches reportSiteLeaveAlert() on Android)
        if (_trackUnitLat != 0 && _trackUnitLon != 0 && _trackUnitRadius > 0) {
          CLLocation *siteLoc = [[CLLocation alloc] initWithLatitude:_trackUnitLat longitude:_trackUnitLon];
          CLLocationDistance dist = [latest distanceFromLocation:siteLoc];
          if (dist > (_trackUnitRadius + 10.0) &&
              (!_trackLastSiteLeaveAt || -[_trackLastSiteLeaveAt timeIntervalSinceNow] >= 600.0)) {
            _trackLastSiteLeaveAt = [NSDate date];
            NSURL *alertUrl = [NSURL URLWithString:[NSString stringWithFormat:@"%@/api/mobile/site-leave-alert/", [base stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@"/"]]]];
            if (alertUrl) {
              NSMutableURLRequest *alertReq = [NSMutableURLRequest requestWithURL:alertUrl];
              alertReq.HTTPMethod = @"POST";
              [alertReq setValue:@"application/json" forHTTPHeaderField:@"Content-Type"];
              if (key.length > 0) {
                [alertReq setValue:key forHTTPHeaderField:@"X-API-Key"];
              }
              NSDictionary *alertBody = @{
                @"emp_code": emp,
                @"emp_name": _trackEmpName ?: emp,
                @"comp_code": _trackCompCode ?: @"",
                @"unit_name": _trackUnitLabel ?: @"Assigned Site",
                @"distance_meters": @(llround(dist)),
                @"allowed_radius_meters": @(llround(_trackUnitRadius)),
                @"latitude": [NSString stringWithFormat:@"%.6f", latest.coordinate.latitude],
                @"longitude": [NSString stringWithFormat:@"%.6f", latest.coordinate.longitude],
              };
              alertReq.HTTPBody = [NSJSONSerialization dataWithJSONObject:alertBody options:0 error:nil];
              [[[NSURLSession sharedSession] dataTaskWithRequest:alertReq] resume];
            }
          }
        }
      }
    }
  }
  if (_fixResolve == nil) {
    return; // warm-up result: CoreLocation caches it for the next request
  }
  for (CLLocation *location in locations) {
    if (![self isUsable:location]) {
      continue;
    }
    if ([self isMock:location]) {
      _bestFix = location;
      [self finishAccurateFix];
      return;
    }
    if ([self location:location isBetterThan:_bestFix]) {
      _bestFix = location;
    }
    [self emitFix:location final:NO source:@"gps"];
    if (location.horizontalAccuracy <= _targetAccuracy) {
      _bestFix = location;
      [self finishAccurateFix];
      return;
    }
  }
}

- (void)locationManager:(CLLocationManager *)manager didFailWithError:(NSError *)error
{
  if (_fixResolve == nil) {
    return;
  }
  if (error.code == kCLErrorDenied) {
    [self finishAccurateFix];
  }
  // kCLErrorLocationUnknown is temporary: keep waiting until the timeout.
}

@end

#pragma mark - PrintPdfModule

@interface PrintPdfModule : NSObject <RCTBridgeModule, WKNavigationDelegate>
@end

@implementation PrintPdfModule {
  WKWebView *_webView;
  NSString *_jobName;
  RCTPromiseResolveBlock _resolve;
  RCTPromiseRejectBlock _reject;
}

RCT_EXPORT_MODULE(PrintPdfModule);

+ (BOOL)requiresMainQueueSetup
{
  return YES;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

- (void)cleanUpWebView
{
  _webView.navigationDelegate = nil;
  [_webView removeFromSuperview];
  _webView = nil;
}

- (UIPrintInteractionController *)controllerForJob:(NSString *)jobName
{
  UIPrintInteractionController *controller = [UIPrintInteractionController sharedPrintController];
  UIPrintInfo *info = [UIPrintInfo printInfo];
  info.outputType = UIPrintInfoOutputGeneral;
  info.jobName = jobName.length > 0 ? jobName : @"Salary_Slip";
  controller.printInfo = info;
  controller.printFormatter = nil;
  controller.printingItem = nil;
  return controller;
}

// Opens the iOS print sheet. Its share button offers "Save to Files", so the user can keep the PDF.
- (void)presentController:(UIPrintInteractionController *)controller
{
  [controller presentAnimated:YES
            completionHandler:^(UIPrintInteractionController *_Nonnull pc, BOOL completed, NSError *_Nullable error) {
              [self cleanUpWebView];
            }];
}

RCT_EXPORT_METHOD(print:(NSString *)html
                  jobName:(NSString *)jobName
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  if (html.length == 0) {
    reject(@"EMPTY_HTML", @"Nothing to print", nil);
    return;
  }
  if (_reject) {
    _reject(@"CANCELLED", @"A newer print request replaced this one", nil);
  }
  [self cleanUpWebView];

  _jobName = jobName;
  _resolve = resolve;
  _reject = reject;

  WKWebViewConfiguration *config = [WKWebViewConfiguration new];
  _webView = [[WKWebView alloc] initWithFrame:CGRectMake(-2000, 0, 595, 842) configuration:config];
  _webView.navigationDelegate = self;
  _webView.alpha = 0.01;
  _webView.userInteractionEnabled = NO;
  [NGKeyWindow() addSubview:_webView];
  [_webView loadHTMLString:html baseURL:[NSURL URLWithString:@"about:blank"]];
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation
{
  if (webView != _webView || _resolve == nil) {
    return;
  }
  RCTPromiseResolveBlock resolve = _resolve;
  _resolve = nil;
  _reject = nil;

  // Give images (logo) a moment to finish painting before building the print pages.
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.4 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    UIPrintInteractionController *controller = [self controllerForJob:self->_jobName];
    controller.printFormatter = webView.viewPrintFormatter;
    [self presentController:controller];
    resolve(@(YES));
  });
}

- (void)webView:(WKWebView *)webView didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error
{
  [self failLoad:webView error:error];
}

- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error
{
  [self failLoad:webView error:error];
}

- (void)failLoad:(WKWebView *)webView error:(NSError *)error
{
  if (webView != _webView || _reject == nil) {
    return;
  }
  RCTPromiseRejectBlock reject = _reject;
  _resolve = nil;
  _reject = nil;
  [self cleanUpWebView];
  reject(@"LOAD_FAILED", error.localizedDescription ?: @"Could not prepare the document", error);
}

RCT_EXPORT_METHOD(printPdfBase64:(NSString *)base64Data
                  jobName:(NSString *)jobName
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSString *payload = base64Data ?: @"";
  NSRange comma = [payload rangeOfString:@","];
  if ([payload hasPrefix:@"data:"] && comma.location != NSNotFound) {
    payload = [payload substringFromIndex:comma.location + 1];
  }
  NSData *pdf = [[NSData alloc] initWithBase64EncodedString:payload
                                                    options:NSDataBase64DecodingIgnoreUnknownCharacters];
  if (pdf.length == 0 || ![UIPrintInteractionController canPrintData:pdf]) {
    reject(@"INVALID_PDF", @"The PDF could not be opened", nil);
    return;
  }
  UIPrintInteractionController *controller = [self controllerForJob:jobName];
  controller.printingItem = pdf;
  [self presentController:controller];
  resolve(@(YES));
}

@end
