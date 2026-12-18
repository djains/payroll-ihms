import { ApiResponse } from '../api/client';
import { showToast } from '../store/toastStore';

export interface HandleApiResultOptions<T = any> {
  successTitle?: string;
  successMessage?: string;
  errorTitle?: string;
  errorMessage?: string;
  onSuccess?: (data: T | undefined) => void;
  onError?: (error: string) => void;
}

/**
 * Standardizes handling of ApiResponse<T> (which never throws).
 * Shows a success toast and runs onSuccess only when res.success is true;
 * otherwise shows an error toast with res.error and keeps the user on the form.
 */
export function handleApiResult<T = any>(
  res: ApiResponse<T>,
  options: HandleApiResultOptions<T> = {}
): boolean {
  if (res.success) {
    if (options.successMessage || options.successTitle) {
      showToast({
        type: 'success',
        title: options.successTitle || 'Success',
        message: options.successMessage || 'Operation completed successfully.',
      });
    }
    options.onSuccess?.(res.data);
    return true;
  }

  const errMsg = res.error || options.errorMessage || 'Request failed. Please try again.';
  showToast({
    type: 'error',
    title: options.errorTitle || 'Error',
    message: errMsg,
  });
  options.onError?.(errMsg);
  return false;
}
