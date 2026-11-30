import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Ensure iOS HTTPCookieStorage accepts and persists all session cookies from Django backend.
    // Core cookie capture & injection for React Native requests is handled in SessionCookieInterceptor.m.
    HTTPCookieStorage.shared.cookieAcceptPolicy = .always
    return true
  }
}
