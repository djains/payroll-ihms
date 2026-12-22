import React, { useState, useEffect } from 'react';
import { View, Text, Image, RefreshControl, TouchableOpacity, LayoutAnimation, Platform, UIManager, Modal, TouchableWithoutFeedback, ScrollView, Keyboard, useWindowDimensions } from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from 'react-native-vector-icons/Ionicons';
import { styles } from './ProfileScreen.styles';
import { AppScreenContainer, AppIcon, AppTextInput, AppButton, PasswordStrengthMeter, LanguageToggle, CustomAlertModal } from '../../components/common';
import { useTranslation } from '../../i18n';
import { useAuthStore } from '../../store/authStore';
import { useNavigation } from '../../navigation/navigationContext';
import { staffApi, apiClient, authApi } from '../../api';
import { showToast } from '../../store/toastStore';
import { colors } from '../../theme/colors';
import { ms } from '../../theme/responsive';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// In-memory persistent cache for instant loading without flicker
let cachedProfileData: {
  empCode: string;
  salaryInfo: any;
  profileData: any;
  profileScope: any;
  avatarSource?: any;
} | null = null;

export function clearProfileCache() {
  cachedProfileData = null;
}

export const ProfileScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { width: winWidth, height: windowHeight } = useWindowDimensions();
  const { currentUser, logout, updateCurrentUser } = useAuthStore();
  const { goBack } = useNavigation();
  const { t } = useTranslation();

  const isCompanyAdmin =
    String(currentUser?.role || '').toUpperCase() === 'COMPANY_ADMIN' ||
    String(currentUser?.role || '').toUpperCase() === 'SUPERADMIN' ||
    String(currentUser?.backendRole || '').toLowerCase().includes('company');

  const empCode = currentUser?.empCode || currentUser?.username || '';
  const brandColor = colors.primary; // app theme (crimson)

  // Strictly match cache to current empCode so previous user's data NEVER leaks
  const validCache = cachedProfileData && cachedProfileData.empCode === empCode ? cachedProfileData : null;

  const [salaryInfo, setSalaryInfo] = useState<any | null>(validCache?.salaryInfo ?? null);
  const [profileData, setProfileData] = useState<any | null>(validCache?.profileData ?? null);
  const [profileScope, setProfileScope] = useState<any | null>(
    (currentUser as any)?.scope || validCache?.profileScope || null
  );
  const [avatarSource, setAvatarSource] = useState<any | null>(
    validCache?.avatarSource ?? (currentUser?.avatarUrl ? { uri: currentUser.avatarUrl } : null)
  );
  const [avatarError, setAvatarError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isPhotoModalVisible, setIsPhotoModalVisible] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [activeProfileTab, setActiveProfileTab] = useState<'overview' | 'work' | 'settings'>('overview');

  // ─── Photo Picker Handlers ──────────────────────────────────────────
  const handleTakePhoto = () => {
    setIsPhotoModalVisible(false);
    setTimeout(() => {
      launchCamera(
        {
          mediaType: 'photo',
          cameraType: 'front',
          quality: 0.6,
          maxWidth: 1024,
          maxHeight: 1024,
          includeBase64: true,
          saveToPhotos: false,
        },
        async (response) => {
          if (response.didCancel) return;
          if (response.errorCode || response.errorMessage) {
            showToast({
              type: 'error',
              title: 'Camera Error',
              message: response.errorMessage || `Could not open camera (${response.errorCode}).`,
            });
            return;
          }
          if (response.assets && response.assets.length > 0) {
            const asset = response.assets[0];
            if (asset.uri) {
              await processNewAvatar(asset.uri, asset.base64);
            }
          }
        }
      );
    }, 250);
  };

  const handleChooseFromGallery = () => {
    setIsPhotoModalVisible(false);
    setTimeout(() => {
      launchImageLibrary(
        {
          mediaType: 'photo',
          quality: 0.6,
          maxWidth: 1024,
          maxHeight: 1024,
          includeBase64: true,
        },
        async (response) => {
          if (response.didCancel) return;
          if (response.errorCode || response.errorMessage) {
            showToast({
              type: 'error',
              title: 'Gallery Error',
              message: response.errorMessage || `Could not open gallery (${response.errorCode}).`,
            });
            return;
          }
          if (response.assets && response.assets.length > 0) {
            const asset = response.assets[0];
            if (asset.uri) {
              await processNewAvatar(asset.uri, asset.base64);
            }
          }
        }
      );
    }, 250);
  };

  const handleRemovePhoto = () => {
    setIsPhotoModalVisible(false);
    setAvatarSource(null);
    setAvatarError(false);
    updateCurrentUser({ avatarUrl: undefined });
    if (cachedProfileData) {
      cachedProfileData.avatarSource = null;
    }
    showToast({
      type: 'info',
      title: 'Photo Reset',
      message: 'Profile photo has been reset to default initials.',
    });
  };

  const processNewAvatar = async (uri: string, base64?: string) => {
    setUploadingPhoto(true);
    const newSrc = { uri };
    setAvatarSource(newSrc);
    setAvatarError(false);
    updateCurrentUser({ avatarUrl: uri });
    if (cachedProfileData) {
      cachedProfileData.avatarSource = newSrc;
    }

    // Dual-sync to backend database so photo saves in Web Portal (Employee Master & Docs)
    try {
      if (empCode) {
        const uploadPromises: Promise<any>[] = [];

        // 1. Upload via modern EmployeeDocument API (for Web Employee Master Documents tab)
        uploadPromises.push(
          staffApi.uploadEmployeeDoc(
            empCode,
            'Original Photo(Passport Size)',
            uri,
            `photo_${empCode}.jpg`
          )
        );

        // 2. Upload via Mobile Service API (for Web Android Document Verification queue)
        if (base64) {
          uploadPromises.push(
            staffApi.uploadMobilePhoto(empCode, base64)
          );
        }

        const results = await Promise.allSettled(uploadPromises);
        const anySucceeded = results.some(
          (r) => r.status === 'fulfilled' && r.value && r.value.success !== false
        );

        if (anySucceeded) {
          showToast({
            type: 'success',
            title: 'Profile Photo Updated',
            message: 'Photo uploaded and synced with web portal.',
          });
        } else {
          const firstErr = results.find(
            (r) => r.status === 'rejected' || (r.status === 'fulfilled' && r.value?.success === false)
          );
          const errMsg =
            firstErr?.status === 'rejected'
              ? String(firstErr.reason?.message || firstErr.reason || 'Upload failed')
              : String((firstErr as PromiseFulfilledResult<any>)?.value?.error || 'Could not upload photo to server.');
          showToast({
            type: 'error',
            title: 'Photo Upload Failed',
            message: errMsg,
          });
        }

        // Re-fetch the saved server photo URL and bust image cache so Profile & Dashboard show the updated photo
        try {
          const freshDocs = await staffApi.getEmployeeDocuments(empCode);
          let serverPath = '';
          if (freshDocs.success && freshDocs.data) {
            const raw = freshDocs.data as any;
            const list: any[] = Array.isArray(raw) ? raw : raw.results || [];
            const sorted = [...list].sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
            const latestPhoto = sorted.find((d: any) => {
              const key = String(d.document_type || d.image_name || '').toLowerCase();
              return (key.includes('photo') || key.includes('passport')) && (d.file || d.file_url || d.image_path || d.image_url);
            });
            if (latestPhoto) {
              serverPath = latestPhoto.file || latestPhoto.file_url || latestPhoto.image_path || latestPhoto.image_url;
            }
          }
          if (!serverPath) {
            const compCode = (currentUser as any)?.scope?.comp_code || (currentUser as any)?.companyId || '';
            if (compCode) {
              serverPath = `/media/employee_documents/${compCode}/${empCode}/photo.jpg`;
            }
          }
          if (serverPath) {
            const sep = serverPath.includes('?') ? '&' : '?';
            const bustedPath = `${serverPath}${sep}v=${Date.now()}`;
            const freshSrc = apiClient.getImageSource(bustedPath);
            if (freshSrc?.uri) {
              setAvatarSource(freshSrc);
              setAvatarError(false);
              updateCurrentUser({ avatarUrl: freshSrc.uri });
              if (cachedProfileData) {
                cachedProfileData.avatarSource = freshSrc;
              }
            }
          }
        } catch {
          // keep optimistic local uri if re-fetch fails
        }
      }
    } catch (e) {
      console.warn('Background avatar upload note:', e);
    } finally {
      setUploadingPhoto(false);
    }
  };

  // Accordion Dropdown toggles
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    identity: true,
    site: true,
    personal: true,
    kyc: true,
    salary: true,
    security: true,
  });

  // Change Password States
  const [isPasswordModalVisible, setIsPasswordModalVisible] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Account Deletion State (Apple Guideline 5.1.1(v))
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteReason, setDeleteReason] = useState('');
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      if (Platform.OS === 'android') {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }
      setKeyboardHeight(e.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      if (Platform.OS === 'android') {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      }
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  const handleChangePassword = async () => {
    setPasswordError(null);
    const cleanOld = oldPassword.trim();
    const cleanNew = newPassword.trim();
    const cleanConfirm = confirmPassword.trim();

    if (!cleanOld) {
      setPasswordError('Please enter your current password.');
      return;
    }

    if (!cleanNew) {
      setPasswordError('Please enter a new password.');
      return;
    }

    if (cleanNew.length < 9) {
      setPasswordError('New password must be at least 9 characters (e.g. Staff@1234).');
      return;
    }

    if (cleanNew === cleanOld) {
      setPasswordError('New password cannot be the same as your current password.');
      return;
    }

    if (cleanNew !== cleanConfirm) {
      setPasswordError('New password and Confirm password do not match.');
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await authApi.changePassword(cleanOld, cleanNew);
      setIsChangingPassword(false);

      if (res.success) {
        setIsPasswordModalVisible(false);
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setPasswordError(null);

        showToast({
          type: 'success',
          title: 'Password Changed Successfully',
          message: 'Your password has been updated. Please log in with your new password.',
        });

        // Backend terminates session on password change; log out on client
        setTimeout(() => {
          logout();
        }, 1200);
      } else {
        let errMessage = 'Failed to change password. Please check your current password.';
        const raw = res.error || (res.data as any)?.detail;
        if (typeof raw === 'string') {
          errMessage = raw;
        } else if (Array.isArray(raw)) {
          errMessage = raw.join(' ');
        } else if (typeof raw === 'object' && raw !== null) {
          errMessage = Object.values(raw).flat().join(' ');
        }
        setPasswordError(errMessage);
        showToast({
          type: 'error',
          title: 'Password Change Failed',
          message: errMessage,
        });
      }
    } catch (err: any) {
      setIsChangingPassword(false);
      const msg = err?.message || 'Network error while changing password.';
      setPasswordError(msg);
      showToast({
        type: 'error',
        title: 'Error',
        message: msg,
      });
    }
  };

  const toggleSection = (key: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedSections((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  const loadProfileData = async () => {
    try {
      if (empCode) {
        console.log(`[API CALL] 🌐 Profile Sync for emp_code=${empCode}`);
        const [salRes, meRes, userDetailsRes, hrEmployeesRes, kycRes, docsRes, modernDocsRes] = await Promise.allSettled([
          staffApi.getSalaryDetails(empCode),
          apiClient.request('/api/auth/me/'),
          apiClient.get<any>(`/api/mobile/GetUserDetails/?userName=${encodeURIComponent(empCode)}`),
          apiClient.get<any>(`/api/hr/employees/?search=${encodeURIComponent(empCode)}`),
          staffApi.getEmployeeKyc(empCode),
          staffApi.getDocumentsStatus(empCode),
          staffApi.getEmployeeDocuments(empCode),
        ]);

        // Always start fresh for the current empCode so previous user's state never leaks
        let newSal: any = null;
        let newScope: any = (currentUser as any)?.scope || null;
        let newProf: any = null;
        let empWorkingHours = 8;
        let newAvatar: any = currentUser?.avatarUrl ? { uri: currentUser.avatarUrl } : null;
        let resolvedPhotoPath: string | null = null;

        // 1. Process HR Employees Master record from SQL (pay_employee_master)
        if (hrEmployeesRes.status === 'fulfilled' && hrEmployeesRes.value.success && hrEmployeesRes.value.data) {
          const raw = hrEmployeesRes.value.data;
          const list = Array.isArray(raw) ? raw : raw.results || [raw];
          const cleanEmp = empCode.trim().toLowerCase();
          const match = list.find((e: any) => String(e.emp_code || '').trim().toLowerCase() === cleanEmp);
          console.log(`[API RESPONSE] 📥 GET /api/hr/employees/?search=${empCode} -> Match: ${match ? match.emp_code : 'None'}`);
          if (match) {
            if (match.working_hours && !isNaN(parseFloat(match.working_hours))) {
              empWorkingHours = parseFloat(match.working_hours) || 8;
            }
            resolvedPhotoPath = match.photo || match.emp_photo || match.image || match.profile_image || null;
            const empMasterPhoto = resolvedPhotoPath;
            resolvedPhotoPath = null;
            newProf = {
              ...newProf,
              emp_name: match.emp_name || newProf?.emp_name,
              emp_code: match.emp_code || empCode,
              father_name: match.emp_father_name || newProf?.father_name,
              designation: match.designation_code || match.grade_code || newProf?.designation,
              unit_name: match.unit_name || newProf?.unit_name,
              unit_code: match.unit_code || newProf?.unit_code,
              client_code: match.client_code || newProf?.client_code,
              client_name: match.client_name || newProf?.client_name,
              emp_mobile_no: match.emp_mobile_no || newProf?.emp_mobile_no,
              emp_email_id: match.emp_email_id || newProf?.emp_email_id,
              emp_current_address: match.emp_current_address || newProf?.emp_current_address,
              emp_current_city: match.emp_current_city || newProf?.emp_current_city,
              emp_current_state: match.emp_current_state || newProf?.emp_current_state,
              emp_current_pin: match.emp_current_pin || newProf?.emp_current_pin,
              joining_date: match.joining_date || newProf?.joining_date,
              birth_date: match.birth_date || newProf?.birth_date,
              confirmation_date: match.confirmation_date || newProf?.confirmation_date,
              gender: match.gender || newProf?.gender,
              bank_branch: match.bank_branch || newProf?.bank_branch,
              shift_time:
                match.in_time && match.out_time
                  ? `${match.in_time} - ${match.out_time}`
                  : match.in_time || newProf?.shift_time,
            };
          }
        }

        // 2. Process Mobile GetUserDetails from SQL (match exact empCode, never blind list[0])
        if (userDetailsRes.status === 'fulfilled' && userDetailsRes.value.success && userDetailsRes.value.data) {
          const uRaw = userDetailsRes.value.data;
          const uCandidates = Array.isArray(uRaw) ? uRaw : [uRaw?.first || uRaw?.data || uRaw].filter(Boolean);
          const cleanEmp = empCode.trim().toLowerCase();
          const uData = uCandidates.find((u: any) => {
            const rowCode = String(u?.EMP_CODE || u?.emp_code || '').trim().toLowerCase();
            return !rowCode || rowCode === cleanEmp;
          });
          if (uData && uData.EMP_NAME && uData.EMP_NAME.trim()) {
            const resolvedName = uData.EMP_NAME.trim();
            newProf = {
              ...newProf,
              emp_name: resolvedName,
              emp_code: uData.EMP_CODE || empCode,
              unit_name: uData.UNIT_NAME || newProf?.unit_name,
              joining_date: uData.JOINING_DATE || newProf?.joining_date,
              birth_date: uData.BIRTH_DATE || newProf?.birth_date,
              gender: uData.GENDER || newProf?.gender,
              company_name: uData.COMP_NAME || newProf?.company_name,
              shift_time: uData.SHIFT_TIME || newProf?.shift_time,
              emp_mobile_no: uData.EMP_MOBILE_NO || newProf?.emp_mobile_no,
              unit_code: uData.UNIT_CODE || newProf?.unit_code,
              client_code: uData.CLIENT_CODE || newProf?.client_code,
              designation: newProf?.designation || uData.GRADE_CODE || 'Staff',
            };
            if (!isCompanyAdmin && currentUser && currentUser.name !== resolvedName) {
              useAuthStore.getState().updateCurrentUser({ name: resolvedName });
            }
            if (uData.JOINING_DATE && currentUser && currentUser.joiningDate !== uData.JOINING_DATE) {
              useAuthStore.getState().updateCurrentUser({ joiningDate: uData.JOINING_DATE });
            }
          }
        }

        // 3. Process Modern hr_employee_kyc record from SQL
        if (kycRes.status === 'fulfilled' && kycRes.value.success && kycRes.value.data) {
          const kRaw = kycRes.value.data;
          const kList = Array.isArray(kRaw) ? kRaw : (kRaw as any).results || [kRaw];
          const cleanEmp = empCode.trim().toLowerCase();
          const kMatch = kList.find((k: any) => String(k.emp_code || '').trim().toLowerCase() === cleanEmp);
          if (kMatch) {
            newProf = {
              ...newProf,
              bank_account_no: kMatch.bank_account_masked || newProf?.bank_account_no,
              ifsc_code: kMatch.ifsc || newProf?.ifsc_code,
              bank_name: kMatch.bank_name || (newProf as any)?.bank_name,
              bank_branch: kMatch.bank_branch || newProf?.bank_branch,
              pan_number: kMatch.pan_masked || newProf?.pan_number,
              aadhaar_number: kMatch.aadhaar_masked || (newProf as any)?.aadhaar_number,
              bank_status: kMatch.bank_status || (newProf as any)?.bank_status,
              bank_approve: kMatch.bank_approve,
            };
          }
        }

        // 4. Resolve Employee Photo from modern employee documents FIRST (newest by id descending)
        if (modernDocsRes.status === 'fulfilled' && modernDocsRes.value.success && modernDocsRes.value.data) {
          const mRaw = modernDocsRes.value.data;
          const mList: any[] = Array.isArray(mRaw) ? mRaw : (mRaw as any).results || [];
          const sortedM = [...mList].sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
          const mPhoto = sortedM.find((d: any) => {
            const key = String(d.document_type || d.image_name || '').toLowerCase();
            return (key.includes('photo') || key.includes('passport')) && (d.file || d.file_url || d.image_path || d.image_url);
          });
          if (mPhoto) {
            resolvedPhotoPath = mPhoto.file || mPhoto.file_url || mPhoto.image_path || mPhoto.image_url;
          }
        }

        // 4b. Fallback to legacy verification documents (hr_document_verification)
        if (!resolvedPhotoPath && docsRes.status === 'fulfilled' && docsRes.value.success && docsRes.value.data) {
          const dRaw = docsRes.value.data;
          const dList: any[] = Array.isArray(dRaw) ? dRaw : (dRaw as any).results || [];
          const sortedD = [...dList].sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
          const photoDoc = sortedD.find((d: any) => {
            const key = String(d.image_name || d.document_type || d.image_raw || '').toLowerCase();
            return (
              key.includes('photo') ||
              key.includes('passport') ||
              key === 'passprt_size_photo' ||
              key === 'employee_photo_upload'
            ) && (d.file_url || d.image_path || d.image_url || d.file);
          });
          if (photoDoc) {
            resolvedPhotoPath = photoDoc.file_url || photoDoc.image_path || photoDoc.image_url || photoDoc.file;
          }
        }

        // 5. Fallback from Mobile GetUserDetails for photo
        if (!resolvedPhotoPath && userDetailsRes.status === 'fulfilled' && userDetailsRes.value.success && userDetailsRes.value.data) {
          const uList = userDetailsRes.value.data;
          const uData = Array.isArray(uList) ? uList[0] : uList;
          if (uData) {
            const rawDept = String(uData.DEPT_CODE || '').trim();
            const looksLikeImg =
              rawDept.toLowerCase().endsWith('.jpg') ||
              rawDept.toLowerCase().endsWith('.png') ||
              rawDept.toLowerCase().endsWith('.jpeg') ||
              rawDept.includes('/') ||
              rawDept.toLowerCase().includes('photo') ||
              rawDept.toLowerCase().includes('emp_images') ||
              rawDept.toLowerCase().includes('temp_images');
            const candidate =
              uData.EMP_PHOTO ||
              uData.PHOTO ||
              uData.IMAGE_PATH ||
              (looksLikeImg ? rawDept : null);
            if (candidate) {
              resolvedPhotoPath = candidate;
            }
          }
        }

        // 6. Direct deterministic fallback for verified web portal uploads when compCode is known:
        // /media/employee_documents/<comp_code>/<emp_code>/photo.jpg
        if (!resolvedPhotoPath && empCode) {
          const compCode = (currentUser as any)?.scope?.comp_code || (currentUser as any)?.companyId || '';
          if (compCode) {
            resolvedPhotoPath = `/media/employee_documents/${compCode}/${empCode}/photo.jpg`;
          }
        }

        if (resolvedPhotoPath) {
          const sep = resolvedPhotoPath.includes('?') ? '&' : '?';
          const bustedUrl = `${resolvedPhotoPath}${sep}v=${Date.now()}`;
          const imgSource = apiClient.getImageSource(bustedUrl);
          console.log('[ProfileScreen][Avatar] resolvedPhotoPath ->', imgSource?.uri);
          if (imgSource) {
            newAvatar = imgSource;
            const curAvatar = currentUser?.avatarUrl || '';
            const curBase = curAvatar.split('?')[0];
            const nextBase = imgSource.uri.split('?')[0];
            if (!curAvatar.startsWith('file://') || curBase !== nextBase) {
              setAvatarSource(imgSource);
              setAvatarError(false);
              if (curBase !== nextBase) {
                updateCurrentUser({ avatarUrl: imgSource.uri });
              }
            }
          }
        }

        // 4. Fallback for Employee Name & Shift from Attendance Logs & Policies
        if (!newProf?.emp_name) {
          try {
            const logRes = await apiClient.get<any>(
              `/api/attendance/android-logs/?emp_code=${encodeURIComponent(empCode)}`
            );
            if (logRes.success && logRes.data) {
              const lList = Array.isArray(logRes.data) ? logRes.data : (logRes.data as any).results || [];
              const cleanEmp = empCode.trim().toLowerCase();
              const lMatch = lList.find((l: any) => String(l.emp_code || '').trim().toLowerCase() === cleanEmp);
              if (lMatch?.emp_name && lMatch.emp_name.trim()) {
                const resolvedLogName = lMatch.emp_name.trim();
                newProf = {
                  ...newProf,
                  emp_name: resolvedLogName,
                  emp_code: empCode,
                };
                if (!isCompanyAdmin && currentUser && currentUser.name !== resolvedLogName) {
                  useAuthStore.getState().updateCurrentUser({ name: resolvedLogName });
                }
              }
            }
          } catch {}
        }

        const formatTime12 = (val: any): string => {
          const s = String(val || '').trim();
          const m = s.match(/^(\d{1,2})(?::(\d{2}))?/);
          if (!m) return s;
          const h = parseInt(m[1], 10);
          const min = m[2] ? parseInt(m[2], 10) : 0;
          if (isNaN(h) || h > 23 || min > 59) return s;
          const period = h >= 12 ? 'PM' : 'AM';
          const h12 = h % 12 === 0 ? 12 : h % 12;
          return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${period}`;
        };

        // 1. Always check /api/mobile/GetEmployeeShift/ FIRST for exact assigned shift_from & shift_to
        try {
          const empShiftRes = await staffApi.getEmployeeShift(empCode);
          if (empShiftRes.success && empShiftRes.data) {
            const sd = empShiftRes.data;
            const now = new Date();
            const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
            const dayEntry = sd.today || sd.days?.find((d) => d.date === todayStr || Number(d.day) === now.getDate()) || null;
            let shiftObj: any = null;
            if (dayEntry?.shift_from && dayEntry?.shift_to) {
              shiftObj = dayEntry;
            } else if (dayEntry?.shift_id != null && Array.isArray(sd.shifts)) {
              shiftObj = sd.shifts.find((s) => String(s.id) === String(dayEntry.shift_id)) || null;
            }
            if (shiftObj?.shift_from && shiftObj?.shift_to) {
              const label = `${formatTime12(shiftObj.shift_from)} - ${formatTime12(shiftObj.shift_to)}`;
              newProf = {
                ...newProf,
                shift_time: shiftObj.shift_name ? `${label} (${shiftObj.shift_name})` : label,
              };
            } else {
              console.log('[ProfileScreen] GetEmployeeShift no exact match:', {
                todayStr,
                today: sd.today,
                dayEntry,
                shiftsCount: sd.shifts?.length || 0,
              });
            }
          }
        } catch {}

        // 2. Check /api/attendance/assignments/ & /api/attendance/policies/
        if (
          !newProf?.shift_time ||
          newProf.shift_time.toLowerCase().includes('flexible') ||
          !newProf.shift_time.includes('-')
        ) {
          try {
            let pol: any = null;
            const assignRes = await apiClient.get<any>(
              `/api/attendance/assignments/?emp_code=${encodeURIComponent(empCode)}`
            );
            if (assignRes.success && assignRes.data) {
              const aList = Array.isArray(assignRes.data) ? assignRes.data : (assignRes.data as any).results || [];
              const myAssign = aList.find((a: any) => String(a.emp_code || '').trim().toLowerCase() === empCode.trim().toLowerCase()) || null;
              if (myAssign?.policy_id) {
                const polRes = await apiClient.get<any>(
                  `/api/attendance/policies/?policy_id=${encodeURIComponent(myAssign.policy_id)}`
                );
                if (polRes.success && polRes.data) {
                  const pList = Array.isArray(polRes.data) ? polRes.data : (polRes.data as any).results || [];
                  pol = pList.find((p: any) => String(p.policy_id).trim() === String(myAssign.policy_id).trim()) || null;
                }
              }
            }

            if (pol?.shifts?.length > 0) {
              const s0 = pol.shifts[0];
              if (s0.in_time && s0.out_time) {
                newProf = {
                  ...newProf,
                  shift_time: pol.policy_name
                    ? `${formatTime12(s0.in_time)} - ${formatTime12(s0.out_time)} (${pol.policy_name})`
                    : `${formatTime12(s0.in_time)} - ${formatTime12(s0.out_time)}`,
                };
              } else if (s0.in_time) {
                const wh = pol.working_hours && !isNaN(parseFloat(pol.working_hours)) ? parseFloat(pol.working_hours) : empWorkingHours;
                const m = String(s0.in_time).match(/^(\d{1,2})(?::(\d{2}))?/);
                let computedOut: string | null = null;
                if (m) {
                  const totalMins = parseInt(m[1], 10) * 60 + (m[2] ? parseInt(m[2], 10) : 0) + Math.round(wh * 60);
                  computedOut = `${Math.floor(totalMins / 60) % 24}:${String(totalMins % 60).padStart(2, '0')}`;
                }
                newProf = {
                  ...newProf,
                  shift_time: computedOut
                    ? pol.policy_name
                      ? `${formatTime12(s0.in_time)} - ${formatTime12(computedOut)} (${pol.policy_name})`
                      : `${formatTime12(s0.in_time)} - ${formatTime12(computedOut)}`
                    : pol.policy_name
                      ? `${formatTime12(s0.in_time)} (${pol.policy_name})`
                      : formatTime12(s0.in_time),
                };
              }
            }
          } catch {}
        }

        // 3. Check /api/masters/shifts/ if unit_code is known and shift_time still lacks out_time
        if (
          newProf?.unit_code &&
          (!newProf?.shift_time ||
            newProf.shift_time.toLowerCase().includes('flexible') ||
            !newProf.shift_time.includes('-'))
        ) {
          try {
            const shiftsRes = await apiClient.get<any>(
              `/api/masters/shifts/?unit_code=${encodeURIComponent(newProf.unit_code)}`
            );
            if (shiftsRes.success && shiftsRes.data) {
              const sList: any[] = Array.isArray(shiftsRes.data)
                ? shiftsRes.data
                : (shiftsRes.data as any).results || [];
              const rawIn = String(newProf?.shift_time || '').trim().slice(0, 5);
              const matchedShift = rawIn
                ? sList.find(
                    (s) =>
                      String(s.shift_from || s.in_time || '').trim().startsWith(rawIn) &&
                      (s.shift_to || s.out_time)
                  )
                : null;
              if (matchedShift) {
                const sIn = matchedShift.shift_from || matchedShift.in_time;
                const sOut = matchedShift.shift_to || matchedShift.out_time;
                const label = `${formatTime12(sIn)} - ${formatTime12(sOut)}`;
                newProf = {
                  ...newProf,
                  shift_time: matchedShift.shift_name ? `${label} (${matchedShift.shift_name})` : label,
                };
              }
            }
          } catch {}
        }

        // If shift_time still only has single in_time (e.g. "13:00" from employee master), compute out_time using working_hours
        if (
          newProf?.shift_time &&
          !newProf.shift_time.toLowerCase().includes('flexible') &&
          !newProf.shift_time.includes('-')
        ) {
          const m = String(newProf.shift_time).trim().match(/^(\d{1,2})(?::(\d{2}))?/);
          if (m) {
            const inH = parseInt(m[1], 10);
            const inMin = m[2] ? parseInt(m[2], 10) : 0;
            const totalMins = inH * 60 + inMin + Math.round(empWorkingHours * 60);
            const outH = Math.floor(totalMins / 60) % 24;
            const outMin = totalMins % 60;
            newProf = {
              ...newProf,
              shift_time: `${formatTime12(`${inH}:${String(inMin).padStart(2, '0')}`)} - ${formatTime12(`${outH}:${String(outMin).padStart(2, '0')}`)}`,
            };
          }
        }

        console.log('[ProfileScreen] Shift Timing Debug:', {
          empCode,
          profShiftTime: newProf?.shift_time,
          scopeInTime: newScope?.in_time,
          scopeOutTime: newScope?.out_time,
        });

        setProfileData(newProf);

        if (salRes.status === 'fulfilled' && salRes.value.success && salRes.value.data) {
          const list = (salRes.value.data as any).results || salRes.value.data;
          if (Array.isArray(list) && list.length > 0) {
            const cleanEmp = empCode.trim().toLowerCase();
            const salMatch = list.find((s: any) => !s.emp_code || String(s.emp_code).trim().toLowerCase() === cleanEmp);
            if (salMatch) {
              newSal = salMatch;
              setSalaryInfo(newSal);
            }
          }
        }

        if (meRes.status === 'fulfilled' && meRes.value.success && meRes.value.data) {
          const meData = meRes.value.data;
          if (meData.scope) {
            newScope = { ...newScope, ...meData.scope };
            setProfileScope(newScope);
          }
          if (meData.profile) {
            newProf = {
              ...newProf,
              ...meData.profile,
              emp_name: newProf?.emp_name || meData.profile?.emp_name,
              shift_time: newProf?.shift_time || meData.profile?.shift_time,
            };
            console.log('[ProfileScreen] Shift Timing Debug:', {
          empCode,
          profShiftTime: newProf?.shift_time,
          scopeInTime: newScope?.in_time,
          scopeOutTime: newScope?.out_time,
        });

        setProfileData(newProf);
          }
        } else if (meRes.status === 'rejected' || (meRes.status === 'fulfilled' && !meRes.value.success)) {
          console.warn('[ProfileScreen] /api/auth/me/ sync skipped or pending');
        }

        // 4. Fetch real Unit Master from SQL /api/masters/units/ for real City, State, and Region
        const targetUnit = newScope?.unit_code || (currentUser as any)?.scope?.unit_code || currentUser?.branchOrUnit || '';
        const tLower = String(targetUnit).trim().toLowerCase();
        let matched: any = null;

        try {
          const unitsRes = await apiClient.get<any>(`/api/masters/units/`);
          if (unitsRes.success && unitsRes.data) {
            const uList = Array.isArray(unitsRes.data) ? unitsRes.data : (unitsRes.data as any).results || [];
            matched = uList.find(
              (u: any) =>
                String(u.unit_code || '').trim().toLowerCase() === tLower ||
                String(u.unit_name || '').trim().toLowerCase() === tLower
            ) || (uList.length === 1 ? uList[0] : null);
          }
        } catch (uErr) {
          console.warn('[ProfileScreen] Error fetching unit master:', uErr);
        }

        if (matched) {
          newScope = {
            ...newScope,
            unit_code: matched.unit_code || newScope?.unit_code,
            unit_name: matched.unit_name || newScope?.unit_name,
            client_code: matched.client_code || newScope?.client_code,
            city: matched.unit_city || newScope?.city,
            state: matched.state_name || newScope?.state,
            region: matched.region || matched.state_name || newScope?.region,
            zone: matched.zone || newScope?.zone,
            location: matched.unit_add1 || matched.unit_add2 || matched.unit_city || newScope?.location,
          };
          newProf = {
            ...newProf,
            unit_name: matched.unit_name || newProf?.unit_name,
            unit_code: matched.unit_code || newProf?.unit_code,
            client_code: matched.client_code || newProf?.client_code,
            emp_current_city: matched.unit_city || newProf?.emp_current_city,
            emp_current_state: matched.state_name || newProf?.emp_current_state,
            address: matched.unit_add1 || matched.unit_add2 || newProf?.address,
          };
          setProfileScope(newScope);
          console.log('[ProfileScreen] Shift Timing Debug:', {
          empCode,
          profShiftTime: newProf?.shift_time,
          scopeInTime: newScope?.in_time,
          scopeOutTime: newScope?.out_time,
        });

        setProfileData(newProf);
        }

        cachedProfileData = {
          empCode,
          salaryInfo: newSal,
          profileData: newProf,
          profileScope: newScope,
          avatarSource: newAvatar,
        };
      }
    } catch (e) {
      console.warn('Could not refresh profile details:', e);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (cachedProfileData && cachedProfileData.empCode !== empCode) {
      cachedProfileData = null;
      setSalaryInfo(null);
      setProfileData(null);
      setProfileScope((currentUser as any)?.scope || null);
      setAvatarSource(currentUser?.avatarUrl ? { uri: currentUser.avatarUrl } : null);
      setAvatarError(false);
    }
    loadProfileData();
  }, [empCode]);

  const onRefresh = () => {
    setRefreshing(true);
    loadProfileData();
  };

  if (!currentUser) {
    return null;
  }

  const employeeName = isCompanyAdmin
    ? (currentUser.name || currentUser.username)
    : (profileData?.emp_name && profileData.emp_name.trim())
    ? profileData.emp_name.trim()
    : (salaryInfo?.emp_name && salaryInfo.emp_name.trim())
    ? salaryInfo.emp_name.trim()
    : (currentUser.name && currentUser.name !== currentUser.username && currentUser.name !== 'Company Admin'
        ? currentUser.name
        : currentUser.username);

  const initials = employeeName
    .split(' ')
    .filter(Boolean)
    .map((n: string) => n[0])
    .join('')
    .substring(0, 2)
    .toUpperCase();

  const unitName = profileScope?.unit_name || profileData?.unit_name || currentUser.branchOrUnit || 'Not Assigned';
  const unitCode = profileScope?.unit_code || profileData?.unit_code || (currentUser as any)?.scope?.unit_code || 'N/A';
  const clientCode = profileScope?.client_code || profileData?.client_code || (currentUser as any)?.scope?.client_code || 'N/A';
  const companyCode = profileScope?.comp_code || currentUser.companyId || '—';

  const grossNum = parseFloat(salaryInfo?.month_total || '0');
  const grossSalary = salaryInfo?.month_total && !isNaN(grossNum) && grossNum > 0
    ? `₹${grossNum.toLocaleString('en-IN')}`
    : 'Not Configured';

  const ctcNum = parseFloat(salaryInfo?.ctc_amount || '0');
  const ctcSalary = salaryInfo?.ctc_amount && !isNaN(ctcNum) && ctcNum > 0
    ? `₹${ctcNum.toLocaleString('en-IN')}`
    : 'Not Configured';

  const d1 = parseFloat(salaryInfo?.dhead1 || '0') || 0;
  const d2 = parseFloat(salaryInfo?.dhead2 || '0') || 0;
  const d3 = parseFloat(salaryInfo?.dhead3 || '0') || 0;
  const netTakeHome = salaryInfo?.month_total && !isNaN(grossNum) && grossNum > 0
    ? `₹${Math.max(0, grossNum - (d1 + d2 + d3)).toLocaleString('en-IN')}`
    : 'Not Configured';

  return (
    <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
    <AppScreenContainer
      scrollable
      contentContainerStyle={styles.container}
      backgroundColor="transparent"
      style={{ backgroundColor: 'transparent' }}
      edges={['top', 'bottom']}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#C62828']} tintColor="#C62828" />}
    >
      {/* ── Unified Evening-Blush Profile Hero Header (Identity Card Merged Into Header + Concave Curve) ── */}
      <View
        style={{
          position: 'relative',
          backgroundColor: '#FCEAEA',
          borderTopWidth: 1.5,
          borderTopColor: 'rgba(198, 40, 40, 0.18)',
          paddingHorizontal: ms(18),
          paddingTop: ms(12),
          paddingBottom: ms(38),
          marginBottom: ms(10),
          overflow: 'hidden',
        }}
      >
        {/* Decorative bubbles (behind content, non-interactive) */}
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 1 }}>
          {[
            // filled soft bubbles
            { size: 150, top: -60, right: -45, bg: 'rgba(198,40,40,0.10)' },
            { size: 110, top: 70, left: -55, bg: 'rgba(198,40,40,0.08)' },
            { size: 64, top: 118, right: 26, bg: 'rgba(255,255,255,0.65)' },
            { size: 38, top: 22, left: '30%', bg: 'rgba(198,40,40,0.09)' },
            { size: 22, top: 96, left: '24%', bg: 'rgba(255,255,255,0.85)' },
            { size: 14, top: 58, right: '30%', bg: 'rgba(198,40,40,0.18)' },
            { size: 10, top: 150, left: 30, bg: 'rgba(198,40,40,0.20)' },
            { size: 8, top: 40, right: 70, bg: 'rgba(255,255,255,0.95)' },
            // outlined rings
            { size: 86, top: -26, left: -26, ring: 'rgba(198,40,40,0.16)' },
            { size: 54, top: 160, right: -14, ring: 'rgba(198,40,40,0.18)' },
            { size: 26, top: 128, left: '62%', ring: 'rgba(198,40,40,0.22)' },
          ].map((b, i) => (
            <View
              key={`bubble-${i}`}
              style={{
                position: 'absolute',
                width: ms(b.size),
                height: ms(b.size),
                borderRadius: ms(b.size / 2),
                top: ms(b.top),
                ...(b.left !== undefined ? { left: typeof b.left === 'number' ? ms(b.left) : (b.left as any) } : {}),
                ...(b.right !== undefined ? { right: typeof b.right === 'number' ? ms(b.right) : (b.right as any) } : {}),
                backgroundColor: b.bg || 'transparent',
                borderWidth: b.ring ? 1.5 : 0,
                borderColor: b.ring || 'transparent',
              }}
            />
          ))}
        </View>

        <View style={{ position: 'relative', zIndex: 3 }}>
          {/* Top Bar: Back + Title + Logout */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: ms(14) }}>
            <TouchableOpacity
              onPress={goBack}
              style={{
                width: ms(36),
                height: ms(36),
                borderRadius: ms(18),
                borderWidth: 1,
                borderColor: '#F2C6C6',
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              activeOpacity={0.75}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <AppIcon name="arrowLeft" size={18} color="#C62828" />
            </TouchableOpacity>

            <Text
              style={{
                fontSize: ms(13.5),
                fontWeight: '800',
                letterSpacing: 0.7,
                color: '#C62828',
                textTransform: 'uppercase',
              }}
            >
              {t('my_profile_title')}
            </Text>

            <TouchableOpacity
              onPress={logout}
              style={{
                width: ms(36),
                height: ms(36),
                borderRadius: ms(18),
                borderWidth: 1,
                borderColor: '#F2C6C6',
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              activeOpacity={0.75}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <AppIcon name="logout" size={17} color="#EF4444" />
            </TouchableOpacity>
          </View>

          {/* Centered Profile Identity Block (Avatar Centered, No Active Badge) */}
          <View style={{ alignItems: 'center', marginBottom: ms(14) }}>
            <TouchableOpacity
              activeOpacity={0.85}
              onPress={() => setIsPhotoModalVisible(true)}
              accessibilityRole="button"
              accessibilityLabel={t('edit_profile_photo')}
              style={{ marginBottom: ms(8) }}
            >
              <View
                style={[
                  styles.avatarBadge,
                  {
                    width: ms(76),
                    height: ms(76),
                    borderRadius: ms(38),
                    borderWidth: 3,
                    borderColor: '#FFFFFF',
                    backgroundColor: brandColor,
                  },
                ]}
              >
                {avatarSource && !avatarError ? (
                  <Image
                    source={avatarSource}
                    style={styles.avatarImage}
                    resizeMode="cover"
                    onError={() => {
                      if (currentUser?.avatarUrl && avatarSource?.uri !== currentUser.avatarUrl) {
                        setAvatarSource({ uri: currentUser.avatarUrl });
                      } else {
                        setAvatarError(true);
                      }
                    }}
                  />
                ) : (
                  <Text style={[styles.avatarText, { fontSize: ms(24) }]}>
                    {initials || currentUser.username?.substring(0, 2).toUpperCase() || 'U'}
                  </Text>
                )}
              </View>
            </TouchableOpacity>

            <Text
              style={[styles.profileName, { textAlign: 'center', marginTop: 0, fontSize: ms(18) }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {employeeName}
            </Text>
          </View>

          {/* Compact KPI Strip inside Header (Emp ID | Unit | Client) */}
          <View
            style={{
              flexDirection: 'row',
              backgroundColor: 'rgba(255, 255, 255, 0.92)',
              borderWidth: 1,
              borderColor: 'rgba(229, 231, 235, 0.95)',
              borderRadius: ms(14),
              paddingVertical: ms(10),
            }}
          >
            <View style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: '#E5E7EB' }}>
              <Text style={{ fontSize: ms(13), fontWeight: '800', color: '#111827' }} numberOfLines={1}>
                {empCode || '—'}
              </Text>
              <Text style={{ fontSize: ms(10), fontWeight: '600', color: '#6B7280', marginTop: ms(2) }}>
                Emp ID
              </Text>
            </View>
            <View style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: '#E5E7EB' }}>
              <Text style={{ fontSize: ms(13), fontWeight: '800', color: '#111827' }} numberOfLines={1}>
                {unitCode || '—'}
              </Text>
              <Text style={{ fontSize: ms(10), fontWeight: '600', color: '#6B7280', marginTop: ms(2) }}>
                Unit
              </Text>
            </View>
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Text style={{ fontSize: ms(13), fontWeight: '800', color: '#C62828' }} numberOfLines={1}>
                {clientCode || '—'}
              </Text>
              <Text style={{ fontSize: ms(10), fontWeight: '600', color: '#6B7280', marginTop: ms(2) }}>
                Client
              </Text>
            </View>
          </View>
        </View>

        {/* Soft Concave Bottom Curve (Exact Dashboard Hero Arch) */}
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: -winWidth * 1.7,
            bottom: -(winWidth * 4.4 - ms(24)),
            width: winWidth * 4.4,
            height: winWidth * 4.4,
            borderRadius: winWidth * 2.2,
            backgroundColor: '#F8FAFC',
            borderWidth: 1.5,
            borderColor: 'rgba(198, 40, 40, 0.22)',
            zIndex: 2,
          }}
        />
      </View>

      {/* SEGMENTED TABS */}
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: '#EBEDF2',
          padding: ms(4),
          borderRadius: ms(999),
          marginHorizontal: ms(18),
          marginBottom: ms(14),
        }}
      >
        {[
          { key: 'overview', label: 'Overview' },
          { key: 'work', label: 'Work & Shift' },
          { key: 'settings', label: 'Settings' },
        ].map((tab) => {
          const isActive = activeProfileTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setActiveProfileTab(tab.key as any)}
              activeOpacity={0.85}
              style={{
                flex: 1,
                paddingVertical: ms(8),
                borderRadius: ms(999),
                backgroundColor: isActive ? '#C62828' : 'transparent',
                alignItems: 'center',
              }}
            >
              <Text
                style={{
                  fontSize: ms(11.5),
                  fontWeight: '700',
                  color: isActive ? '#FFFFFF' : '#4B5563',
                }}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* LANGUAGE SWITCHER CARD */}
      {activeProfileTab === 'settings' && (
      <View style={[styles.accordionCard, { paddingHorizontal: 16, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={styles.accordionTitle}>{t('app_language')}</Text>
          <Text style={styles.accordionSummary}>{t('choose_preferred_language')}</Text>
        </View>
        <View style={{ flexShrink: 0 }}><LanguageToggle /></View>
      </View>

      )}

      {/* 2. ACCORDION: EMPLOYMENT & JOB PROFILE */}
      {activeProfileTab === 'overview' && (
      <View style={styles.accordionCard}>
        <TouchableOpacity
          style={styles.accordionHeader}
          disabled={true}
          activeOpacity={0.7}
        >
          <View style={styles.accordionTitleLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#FCE8E8' }]}>
              <Ionicons name="briefcase-outline" size={18} color="#C62828" />
            </View>
            <View style={styles.accordionTitleCol}>
              <Text style={styles.accordionTitle}>{t('employment_details')}</Text>
            </View>
          </View>
          <View style={styles.chevronBox}>
            <AppIcon
              name={expandedSections.identity ? 'chevronUp' : 'chevronDown'}
              size={18}
              color="#64748B"
            />
          </View>
        </TouchableOpacity>

        {expandedSections.identity && (
          <View style={styles.accordionBody}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('employee_code_label')}</Text>
              <Text style={styles.infoValueHighlight}>{empCode}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('full_name')}</Text>
              <Text style={styles.infoValue}>{employeeName}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('designation_label')}</Text>
              <Text style={styles.infoValue}>{profileData?.designation || currentUser.designation || '-'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('employment_type')}</Text>
              <Text style={styles.infoValue}>{salaryInfo?.job_type || profileData?.employee_type || 'Regular'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('current_status')}</Text>
              <View style={styles.statusChipActive}>
                <View style={styles.statusDotActive} />
                <Text style={styles.statusChipActiveText}>{profileData?.status || t('status_active')}</Text>
              </View>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('joining_date_label')}</Text>
              <Text style={styles.infoValue}>{profileData?.joining_date || currentUser?.joiningDate || '-'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('reporting_officer')}</Text>
              <Text style={styles.infoValue}>{profileData?.reporting_to || '-'}</Text>
            </View>
          </View>
        )}
      </View>

      )}

      {/* 3. ACCORDION: SITE, UNIT & SHIFT DEPLOYMENT */}
      {activeProfileTab === 'work' && (
      <View style={styles.accordionCard}>
        <TouchableOpacity
          style={styles.accordionHeader}
          disabled={true}
          activeOpacity={0.7}
        >
          <View style={styles.accordionTitleLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#FCE8E8' }]}>
              <Ionicons name="location-outline" size={18} color="#C62828" />
            </View>
            <View style={styles.accordionTitleCol}>
              <Text style={styles.accordionTitle}>{t('site_branch_shift')}</Text>
            </View>
          </View>
          <View style={styles.chevronBox}>
            <AppIcon
              name={expandedSections.site ? 'chevronUp' : 'chevronDown'}
              size={18}
              color="#64748B"
            />
          </View>
        </TouchableOpacity>

        {expandedSections.site && (
          <View style={styles.accordionBody}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('assigned_branch_unit')}</Text>
              <Text style={styles.infoValueHighlight}>{unitCode}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('site_branch_name')}</Text>
              <Text style={styles.infoValue}>{unitName}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('client_ref_code')}</Text>
              <Text style={styles.infoValue}>{clientCode}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('site_location_area')}</Text>
              <Text style={[styles.infoValue, { flex: 1, textAlign: 'right' }]} numberOfLines={2}>
                {profileScope?.location || '-'}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('city')}</Text>
              <Text style={styles.infoValue}>
                {profileScope?.city || profileData?.emp_current_city || '—'}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('region_state')}</Text>
              <Text style={styles.infoValue}>
                {profileScope?.region || profileScope?.state || profileData?.emp_current_state || '—'}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('department_label')}</Text>
              <Text style={styles.infoValue}>{profileScope?.department || '—'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('shift_schedule_type')}</Text>
              <Text style={styles.infoValue}>
                {profileData?.shift_time?.includes('(')
                  ? profileData.shift_time.split('(')[1].replace(')', '').trim()
                  : (profileScope?.shift_type && !profileScope.shift_type.toLowerCase().includes('flexible') ? profileScope.shift_type : '—')}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('shift_timings_in_out')}</Text>
              <Text style={styles.infoValue}>
                {profileData?.shift_time
                  ? profileData.shift_time.split('(')[0].trim()
                  : profileScope?.in_time && !profileScope.in_time.toLowerCase().includes('flexible')
                    ? profileScope?.out_time
                      ? `${profileScope.in_time} - ${profileScope.out_time}`
                      : profileScope.in_time
                    : '—'}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('standard_duty_hours')}</Text>
              <Text style={styles.infoValue}>
                {(() => {
                  const rawShift = profileData?.shift_time?.split('(')[0]?.trim() || '';
                  const parts = rawShift.split('-').map((s: string) => s.trim());
                  if (parts.length === 2 && parts[0] && parts[1]) {
                    const parseMins = (tStr: string): number | null => {
                      const m = tStr.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
                      if (!m) return null;
                      let h = parseInt(m[1], 10);
                      const min = parseInt(m[2], 10);
                      const ampm = m[3]?.toUpperCase();
                      if (ampm === 'PM' && h < 12) h += 12;
                      if (ampm === 'AM' && h === 12) h = 0;
                      if (h > 23 || min > 59) return null;
                      return h * 60 + min;
                    };
                    const startM = parseMins(parts[0]);
                    const endM = parseMins(parts[1]);
                    if (startM !== null && endM !== null) {
                      let diff = endM - startM;
                      if (diff <= 0) diff += 24 * 60;
                      const hrs = Math.floor(diff / 60);
                      const mins = diff % 60;
                      return mins > 0 ? `${hrs} hrs ${mins} min` : `${hrs} hrs`;
                    }
                  }
                  const wh = profileScope?.working_hours;
                  if (wh !== undefined && wh !== null && String(wh).trim() !== '') {
                    const num = parseFloat(String(wh));
                    if (!isNaN(num) && num > 0) {
                      return `${Number.isInteger(num) ? num : num.toFixed(1)} hrs`;
                    }
                    return String(wh);
                  }
                  return '—';
                })()}
              </Text>
            </View>
          </View>
        )}
      </View>

      )}

      {/* 4. ACCORDION: PERSONAL & CONTACT DETAILS */}
      {activeProfileTab === 'overview' && (
      <View style={styles.accordionCard}>
        <TouchableOpacity
          style={styles.accordionHeader}
          disabled={true}
          activeOpacity={0.7}
        >
          <View style={styles.accordionTitleLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#FCE8E8' }]}>
              <Ionicons name="person-outline" size={18} color="#C62828" />
            </View>
            <View style={styles.accordionTitleCol}>
              <Text style={styles.accordionTitle}>{t('personal_details')}</Text>
            </View>
          </View>
          <View style={styles.chevronBox}>
            <AppIcon
              name={expandedSections.personal ? 'chevronUp' : 'chevronDown'}
              size={18}
              color="#64748B"
            />
          </View>
        </TouchableOpacity>

        {expandedSections.personal && (
          <View style={styles.accordionBody}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('primary_mobile')}</Text>
              <Text style={styles.infoValueHighlight}>{(profileData?.emp_mobile_no || (currentUser as any)?.phone) ? `+91 ${profileData?.emp_mobile_no || (currentUser as any)?.phone}` : 'Not Provided'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('alternate_mobile')}</Text>
              <Text style={styles.infoValue}>
                {profileData?.emp_mobile_no2 ? `+91 ${profileData.emp_mobile_no2}` : 'Not Provided'}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('father_spouse_name')}</Text>
              <Text style={styles.infoValue}>
                {profileData?.father_name || profileData?.emp_father_name || '-'}
                {profileData?.father_relation ? ` (${profileData.father_relation})` : ''}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('dob')}</Text>
              <Text style={styles.infoValue}>{profileData?.birth_date || '-'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('gender')}</Text>
              <Text style={styles.infoValue}>{profileData?.gender || '-'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('educational_qualification')}</Text>
              <Text style={styles.infoValue}>{profileData?.emp_qualification || '-'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('residential_address')}</Text>
              <Text style={[styles.infoValue, { flex: 1, textAlign: 'right' }]} numberOfLines={2}>
                {profileData?.address || profileData?.emp_current_address || '-'}
              </Text>
            </View>
          </View>
        )}
      </View>
      )}

      {/* 5. ACCORDION: BANK & STATUTORY KYC DETAILS */}
      {activeProfileTab === 'overview' && (
      <View style={styles.accordionCard}>
        <TouchableOpacity
          style={styles.accordionHeader}
          disabled={true}
          activeOpacity={0.7}
        >
          <View style={styles.accordionTitleLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#FCE8E8' }]}>
              <Ionicons name="shield-checkmark-outline" size={18} color="#C62828" />
            </View>
            <View style={styles.accordionTitleCol}>
              <Text style={styles.accordionTitle}>{t('bank_kyc_details')}</Text>
            </View>
          </View>
          <View style={styles.chevronBox}>
            <AppIcon
              name={expandedSections.kyc ? 'chevronUp' : 'chevronDown'}
              size={18}
              color="#64748B"
            />
          </View>
        </TouchableOpacity>

        {expandedSections.kyc && (
          <View style={styles.accordionBody}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('bank_and_branch')}</Text>
              <Text style={styles.infoValue}>
                {[(profileData as any)?.bank_name, profileData?.bank_branch].filter(Boolean).join(' • ') || '-'}
              </Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('bank_account_no')}</Text>
              <Text style={styles.infoValueHighlight}>{profileData?.bank_account_no || '-'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('ifsc_code_label')}</Text>
              <Text style={styles.infoValue}>{profileData?.ifsc_code || '-'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('aadhaar_number')}</Text>
              <Text style={styles.infoValue}>{(profileData as any)?.aadhaar_number || '-'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('pan_card_number')}</Text>
              <Text style={styles.infoValue}>{profileData?.pan_number || '-'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('pf_uan_number')}</Text>
              <Text style={styles.infoValue}>{profileData?.pf_number || '-'}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('esic_ip_number')}</Text>
              <Text style={styles.infoValue}>{profileData?.esic_number || '-'}</Text>
            </View>
          </View>
        )}
      </View>

      )}

      {/* 7. ACCORDION: ACCOUNT SECURITY & PASSWORD */}
      {activeProfileTab === 'settings' && (
      <View style={styles.accordionCard}>
        <TouchableOpacity
          style={styles.accordionHeader}
          disabled={true}
          activeOpacity={0.7}
        >
          <View style={styles.accordionTitleLeft}>
            <View style={[styles.iconBox, { backgroundColor: '#FCE8E8' }]}>
              <Ionicons name="lock-closed-outline" size={18} color="#C62828" />
            </View>
            <View style={styles.accordionTitleCol}>
              <Text style={styles.accordionTitle}>{t('account_security')}</Text>
            </View>
          </View>
          <View style={styles.chevronBox}>
            <AppIcon
              name={expandedSections.security ? 'chevronUp' : 'chevronDown'}
              size={18}
              color="#64748B"
            />
          </View>
        </TouchableOpacity>

        {expandedSections.security && (
          <View style={styles.accordionBody}>
            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('username_emp_id')}</Text>
              <Text style={styles.infoValueHighlight}>{empCode}</Text>
            </View>

            <View style={styles.infoRow}>
              <Text style={styles.infoLabel}>{t('account_status')}</Text>
              <View style={styles.statusChipActive}>
                <View style={styles.statusDotActive} />
                <Text style={styles.statusChipActiveText}>{t('password_protected')}</Text>
              </View>
            </View>

            <Text style={styles.securityNote}>
              {t('security_tip')}
            </Text>

            {/* Direct Inline Change Password Form inside Account Security Card */}
            <View style={{ marginTop: ms(12), gap: ms(10) }}>
              {passwordError && (
                <View style={styles.passwordErrorBox}>
                  <AppIcon name="warning" size={16} color="#DC2626" />
                  <Text style={styles.passwordErrorText}>{passwordError}</Text>
                </View>
              )}

              <AppTextInput
                label={t('current_password_label')}
                placeholder={t('current_password_placeholder')}
                value={oldPassword}
                onChangeText={(txt) => {
                  setOldPassword(txt);
                  if (passwordError) setPasswordError(null);
                }}
                isPassword
                iconLeft="lock"
              />

              <View>
                <AppTextInput
                  label={t('new_password_label')}
                  placeholder={t('new_password_placeholder')}
                  value={newPassword}
                  onChangeText={(txt) => {
                    setNewPassword(txt);
                    if (passwordError) setPasswordError(null);
                  }}
                  isPassword
                  iconLeft="lock"
                  helperText={t('new_password_helper')}
                />
                <PasswordStrengthMeter password={newPassword} minChars={9} />
              </View>

              <View>
                <AppTextInput
                  label={t('confirm_password_label')}
                  placeholder={t('confirm_password_placeholder')}
                  value={confirmPassword}
                  onChangeText={(txt) => {
                    setConfirmPassword(txt);
                    if (passwordError) setPasswordError(null);
                  }}
                  isPassword
                  iconLeft="lock"
                />
                {confirmPassword.length > 0 && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -4 }}>
                    <AppIcon
                      name={newPassword === confirmPassword ? 'checkmark' : 'warning'}
                      size={12}
                      color={newPassword === confirmPassword ? '#15803D' : '#DC2626'}
                    />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: newPassword === confirmPassword ? '#15803D' : '#DC2626' }}>
                      {newPassword === confirmPassword ? 'Passwords match' : 'Passwords do not match'}
                    </Text>
                  </View>
                )}
              </View>

              <AppButton
                title={t('change_password_title')}
                onPress={handleChangePassword}
                loading={isChangingPassword}
                disabled={isChangingPassword}
              />

              <View style={{ borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 14, marginTop: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#DC2626', marginBottom: 4 }}>
                  Delete Account
                </Text>
                <Text style={{ fontSize: 11, color: '#64748B', marginBottom: 10, lineHeight: 16 }}>
                  Your login will be deactivated immediately. Statutory attendance and payroll records are retained by your employer as required by law.
                </Text>
                <TouchableOpacity
                  onPress={() => {
                    setDeletePassword('');
                    setDeleteReason('');
                    setDeleteError(null);
                    setDeleteModalVisible(true);
                  }}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    paddingVertical: 11,
                    borderRadius: 10,
                    backgroundColor: '#FEF2F2',
                    borderWidth: 1,
                    borderColor: '#FECACA',
                  }}
                  activeOpacity={0.75}
                >
                  <Ionicons name="trash-outline" size={16} color="#DC2626" />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#DC2626' }}>
                    Delete Account
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </View>
      )}

      {/* DELETE ACCOUNT CONFIRMATION MODAL */}
      <Modal
        visible={deleteModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!isDeletingAccount) {
            setDeleteModalVisible(false);
          }
        }}>
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.55)',
            justifyContent: 'center',
            padding: 20,
          }}>
          <View
            style={{
              backgroundColor: '#FFFFFF',
              borderRadius: 16,
              padding: 20,
              borderWidth: 1,
              borderColor: '#FEE2E2',
            }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: '#DC2626', marginBottom: 6 }}>
              Delete Account
            </Text>
            <Text style={{ fontSize: 13, color: '#4B5563', marginBottom: 14, lineHeight: 19 }}>
              This action is permanent and will deactivate your account. Enter your password to confirm.
            </Text>

            {deleteError ? (
              <Text style={{ color: '#DC2626', fontSize: 12, marginBottom: 10 }}>
                {deleteError}
              </Text>
            ) : null}

            <AppTextInput
              label="Password *"
              placeholder="Enter your password"
              value={deletePassword}
              onChangeText={(text: string) => {
                setDeletePassword(text);
                if (deleteError) setDeleteError('');
              }}
              secureTextEntry
              editable={!isDeletingAccount}
            />

            <View style={{ height: 10 }} />

            <AppTextInput
              label="Reason (Optional)"
              placeholder="Reason for deleting account"
              value={deleteReason}
              onChangeText={setDeleteReason}
              editable={!isDeletingAccount}
            />

            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
              <TouchableOpacity
                onPress={() => {
                  setDeleteModalVisible(false);
                  setDeletePassword('');
                  setDeleteReason('');
                  setDeleteError('');
                }}
                disabled={isDeletingAccount}
                style={{
                  paddingVertical: 10,
                  paddingHorizontal: 16,
                  borderRadius: 10,
                  backgroundColor: '#F3F4F6',
                }}>
                <Text style={{ color: '#374151', fontWeight: '600', fontSize: 14 }}>
                  Cancel
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                disabled={isDeletingAccount}
                onPress={async () => {
                  if (!deletePassword.trim()) {
                    setDeleteError('Please enter your password.');
                    return;
                  }
                  setIsDeletingAccount(true);
                  setDeleteError('');
                  try {
                    const res = await authApi.deleteAccount({
                      login_id: currentUser?.username || empCode,
                      password: deletePassword.trim(),
                      reason: deleteReason.trim() || undefined,
                    });
                    if (res.success) {
                      setDeleteModalVisible(false);
                      showToast({
                        type: 'success',
                        title: 'Account Deleted',
                        message: res.data?.message || 'Account deleted successfully.',
                      });
                      await logout();
                    } else {
                      setDeleteError(res.error || 'Failed to delete account.');
                    }
                  } catch (err: any) {
                    setDeleteError(err?.message || 'Something went wrong.');
                  } finally {
                    setIsDeletingAccount(false);
                  }
                }}
                style={{
                  paddingVertical: 10,
                  paddingHorizontal: 16,
                  borderRadius: 10,
                  backgroundColor: isDeletingAccount ? '#FCA5A5' : '#DC2626',
                }}>
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 14 }}>
                  {isDeletingAccount ? 'Deleting...' : 'Delete Permanently'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* PHOTO ACTION MODAL (same popup style as Start / End Break) */}
      <CustomAlertModal
        visible={isPhotoModalVisible}
        type="choose"
        icon="person-circle-outline"
        title={t('profile_photo')}
        message={t('photo_modal_subtitle')}
        onClose={() => setIsPhotoModalVisible(false)}
        buttons={[
          { text: t('take_new_photo'), icon: 'camera', onPress: handleTakePhoto },
          { text: t('choose_from_gallery'), icon: 'image', onPress: handleChooseFromGallery },
          ...(avatarSource && !avatarError
            ? [{ text: t('remove_photo'), icon: 'trash', style: 'destructive' as const, onPress: handleRemovePhoto }]
            : []),
          { text: t('cancel'), style: 'cancel' as const, onPress: () => setIsPhotoModalVisible(false) },
        ]}
      />

      {/* CHANGE PASSWORD MODAL */}
      <Modal
        visible={isPasswordModalVisible}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => {
          if (!isChangingPassword) {
            Keyboard.dismiss();
            setIsPasswordModalVisible(false);
          }
        }}
      >
        <TouchableWithoutFeedback
          onPress={() => {
            if (!isChangingPassword) {
              Keyboard.dismiss();
              setIsPasswordModalVisible(false);
            }
          }}
        >
          <View
            style={[
              styles.passwordModalBackdrop,
              {
                paddingBottom:
                  keyboardHeight > 0
                    ? keyboardHeight + (Platform.OS === 'android' ? ms(12) : ms(16))
                    : Math.max(insets.bottom + ms(16), ms(24)),
              },
            ]}
          >
            <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
              <View
                style={[
                  styles.passwordModalCard,
                  {
                    maxHeight: Math.min(
                      ms(560),
                      windowHeight - (keyboardHeight > 0 ? keyboardHeight + ms(50) : ms(100))
                    ),
                    borderBottomLeftRadius: keyboardHeight > 0 ? ms(24) : 0,
                    borderBottomRightRadius: keyboardHeight > 0 ? ms(24) : 0,
                  },
                ]}
              >
                <View style={styles.photoModalHandle} />

                <View style={styles.passwordModalHeader}>
                  <View style={styles.passwordModalIconWrap}>
                    <AppIcon name="lock" size={20} color="#4F46E5" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.photoModalTitle}>{t('change_password_title')}</Text>
                    <Text style={styles.photoModalSubtitle}>
                      Enter current password and choose a new password
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => {
                      Keyboard.dismiss();
                      setIsPasswordModalVisible(false);
                    }}
                    style={styles.modalCloseBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    disabled={isChangingPassword}
                  >
                    <AppIcon name="close" size={16} color="#64748B" />
                  </TouchableOpacity>
                </View>

                {passwordError && (
                  <View style={styles.passwordErrorBox}>
                    <AppIcon name="warning" size={16} color="#DC2626" />
                    <Text style={styles.passwordErrorText}>{passwordError}</Text>
                  </View>
                )}

                <ScrollView
                  bounces={false}
                  showsVerticalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ gap: ms(12), paddingTop: ms(4), paddingBottom: ms(12) }}
                >
                  <AppTextInput
                    label={t('current_password_label')}
                    placeholder={t('current_password_placeholder')}
                    value={oldPassword}
                    onChangeText={(txt) => {
                      setOldPassword(txt);
                      if (passwordError) setPasswordError(null);
                    }}
                    isPassword
                    iconLeft="lock"
                  />

                  <View>
                    <AppTextInput
                      label={t('new_password_label')}
                      placeholder={t('new_password_placeholder')}
                      value={newPassword}
                      onChangeText={(txt) => {
                        setNewPassword(txt);
                        if (passwordError) setPasswordError(null);
                      }}
                      isPassword
                      iconLeft="lock"
                      helperText={t('new_password_helper')}
                    />
                    <PasswordStrengthMeter password={newPassword} minChars={9} />
                  </View>

                  <View>
                    <AppTextInput
                      label={t('confirm_password_label')}
                      placeholder={t('confirm_password_placeholder')}
                      value={confirmPassword}
                      onChangeText={(txt) => {
                        setConfirmPassword(txt);
                        if (passwordError) setPasswordError(null);
                      }}
                      isPassword
                      iconLeft="lock"
                    />
                    {confirmPassword.length > 0 && (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -4 }}>
                        <AppIcon
                          name={newPassword === confirmPassword ? 'checkmark' : 'warning'}
                          size={12}
                          color={newPassword === confirmPassword ? '#15803D' : '#DC2626'}
                        />
                        <Text style={{ fontSize: 11, fontWeight: '700', color: newPassword === confirmPassword ? '#15803D' : '#DC2626' }}>
                          {newPassword === confirmPassword ? 'Passwords match' : 'Passwords do not match'}
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.passwordModalActions}>
                    <AppButton
                      title={t('cancel')}
                      variant="secondary"
                      onPress={() => {
                        Keyboard.dismiss();
                        setIsPasswordModalVisible(false);
                      }}
                      disabled={isChangingPassword}
                      style={{ flex: 1 }}
                    />
                    <AppButton
                      title={isChangingPassword ? t('loading') : 'Update Password'}
                      variant="primary"
                      onPress={handleChangePassword}
                      loading={isChangingPassword}
                      disabled={isChangingPassword}
                      style={{ flex: 2 }}
                      customColor="#4F46E5"
                    />
                  </View>
                </ScrollView>
              </View>
            </TouchableWithoutFeedback>
          </View>
        </TouchableWithoutFeedback>
      </Modal>
    </AppScreenContainer>
    </View>
  );
};
