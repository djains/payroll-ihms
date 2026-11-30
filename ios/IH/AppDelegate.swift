import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    // Ensure iOS HTTPCookieStorage accepts and persists all session cookies from Django backend
    HTTPCookieStorage.shared.cookieAcceptPolicy = .always
    return true
  }
}

