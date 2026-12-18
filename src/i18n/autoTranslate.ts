import { AppLanguage } from '../store/languageStore';

const EXACT_TOAST_AND_MODAL_HI: Record<string, string> = {
  // Buttons
  ok: 'ठीक है',
  done: 'पूर्ण',
  cancel: 'रद्द करें',
  close: 'बंद करें',
  yes: 'हाँ',
  no: 'नहीं',
  confirm: 'पुष्टि करें',
  delete: 'हटाएँ',
  remove: 'हटाएँ',
  save: 'सहेजें',
  submit: 'सबमिट करें',
  retry: 'पुनः प्रयास करें',
  logout: 'लॉग आउट',
  'sign out': 'साइन आउट',
  'yes, logout': 'हाँ, लॉग आउट करें',
  continue: 'जारी रखें',
  allow: 'अनुमति दें',
  settings: 'सेटिंग्स',
  'open settings': 'सेटिंग्स खोलें',

  // Common Titles & Messages
  success: 'सफल',
  'saved!': 'सहेजा गया!',
  error: 'त्रुटि',
  warning: 'चेतावनी',
  info: 'जानकारी',
  'slip not ready': 'पर्ची तैयार नहीं है',
  'no processed salary record found.': 'कोई प्रोसेस्ड वेतन रिकॉर्ड नहीं मिला।',
  'no processed salary record found for this period.': 'इस अवधि के लिए कोई प्रोसेस्ड वेतन रिकॉर्ड नहीं मिला।',
  'preset applied': 'प्रीसेट लागू हो गया',
  'all permissions cleared.': 'सभी अनुमतियाँ हटा दी गईं।',
  'read-only access set for all features.': 'सभी सुविधाओं के लिए केवल-पढ़ने की अनुमति सेट की गई।',
  'read, create & update enabled for all features.': 'सभी सुविधाओं के लिए पढ़ना, बनाना और अपडेट सक्षम किया गया।',
  'network error': 'नेटवर्क त्रुटि',
  'session expired': 'सत्र समाप्त हो गया',
  'session expired. please log in again.': 'सत्र समाप्त हो गया। कृपया पुनः लॉग इन करें।',
  'please wait': 'कृपया प्रतीक्षा करें',
  'loading...': 'लोड हो रहा है...',
  'confirm logout': 'लॉग आउट की पुष्टि करें',
  'are you sure you want to logout?': 'क्या आप वाकई लॉग आउट करना चाहते हैं?',
  'are you sure you want to sign out?': 'क्या आप वाकई साइन आउट करना चाहते हैं?',
};

export function autoTranslateUiText(text: string | undefined, language: AppLanguage): string {
  if (!text) return '';
  if (language !== 'hi') return text;
  const trimmed = text.trim();
  const key = trimmed.toLowerCase();
  if (EXACT_TOAST_AND_MODAL_HI[key]) {
    return EXACT_TOAST_AND_MODAL_HI[key];
  }
  return text;
}
