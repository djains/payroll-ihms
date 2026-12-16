import { create } from './createStore';
import { showToast } from './toastStore';
import NetInfo from '@react-native-community/netinfo';
import { staffApi } from '../api';

export interface OfflinePunch {
  id: string;
  empId: string;
  type: 'IN' | 'OUT';
  timestamp: string;
  latitude: number;
  longitude: number;
  address?: string;
  photoUri?: string;
  synced: boolean;
}

export interface OfflineClaim {
  id: string;
  empId: string;
  clientCode?: string;
  state?: string;
  unitCode?: string;
  shop?: string;
  type: 'PETTY_CASH' | 'TRAVEL' | 'MISC';
  amount: number;
  description: string;
  timestamp: string;
  receiptUri?: string;
  synced: boolean;
}

export interface OfflineQueueState {
  isOnline: boolean;
  offlinePunches: OfflinePunch[];
  offlineClaims: OfflineClaim[];

  // Actions
  enqueuePunch: (punch: Omit<OfflinePunch, 'id' | 'synced'>) => void;
  enqueueClaim: (claim: Omit<OfflineClaim, 'id' | 'synced'>) => void;
  syncAll: () => Promise<void>;
  setOnlineStatus: (online: boolean) => void;
  clearQueue: () => void;
}

export const useOfflineQueueStore = create<OfflineQueueState>((set, get) => ({
  isOnline: true,
  offlinePunches: [],
  offlineClaims: [],

  enqueuePunch: (punchData) => {
    const isOnline = get().isOnline;
    const newPunch: OfflinePunch = {
      ...punchData,
      id: `PUNCH_${Date.now()}`,
      synced: isOnline,
    };

    set((state) => ({
      offlinePunches: [newPunch, ...state.offlinePunches],
    }));

    if (isOnline) {
      showToast({
        type: 'success',
        title: 'Attendance Marked',
        message: `Punch ${newPunch.type} recorded at ${newPunch.timestamp}.`,
      });
    } else {
      showToast({
        type: 'warning',
        title: 'Saved Offline',
        message: 'No internet connection. Punch stored locally in offline queue.',
      });
    }
  },

  enqueueClaim: (claimData) => {
    const isOnline = get().isOnline;
    const newClaim: OfflineClaim = {
      ...claimData,
      id: `CLAIM_${Date.now()}`,
      synced: isOnline,
    };

    set((state) => ({
      offlineClaims: [newClaim, ...state.offlineClaims],
    }));

    if (isOnline) {
      showToast({
        type: 'success',
        title: 'Claim Submitted',
        message: `Claim for ₹${newClaim.amount} submitted successfully.`,
      });
    } else {
      showToast({
        type: 'warning',
        title: 'Saved Offline',
        message: 'Claim queued locally. Will automatically sync when online.',
      });
    }
  },

  syncAll: async () => {
    const { offlinePunches, offlineClaims } = get();
    const unsyncedPunches = offlinePunches.filter((p) => !p.synced);
    const unsyncedClaims = offlineClaims.filter((c) => !c.synced);

    if (unsyncedPunches.length === 0 && unsyncedClaims.length === 0) {
      showToast({
        type: 'info',
        title: 'Up to Date',
        message: 'All punches and claims are already synchronized.',
      });
      return;
    }

    // Process punches and claims against backend
    const syncedPunchIds = new Set<string>();
    const syncedClaimIds = new Set<string>();
    let failedCount = 0;

    for (const punch of unsyncedPunches) {
      try {
        const res = await staffApi.recordPunch({
          emp_code: punch.empId,
          attendances_click: punch.type === 'IN' ? 'Attendances_intime' : 'Attendances_outtime',
          photo_base64: punch.photoUri || '',
          unit_emplatitude: String(punch.latitude),
          unit_emplongtitude: String(punch.longitude),
          ...(punch.address ? { unit_empaddress: punch.address } : {}),
        });
        if (res.success) {
          syncedPunchIds.add(punch.id);
        } else {
          failedCount++;
        }
      } catch (err) {
        failedCount++;
        console.warn('[OfflineQueue] Sync punch error:', err);
      }
    }

    for (const claim of unsyncedClaims) {
      try {
        if (claim.type === 'PETTY_CASH' && claim.empId) {
          const fd = new FormData();
          if (claim.clientCode) fd.append('client_code', claim.clientCode);
          if (claim.state) fd.append('state', claim.state);
          if (claim.unitCode) fd.append('unit_code', claim.unitCode);
          fd.append('emp_code', claim.empId);
          fd.append('request_date', new Date().toLocaleDateString('en-GB'));
          fd.append('item', claim.description || '');
          if (claim.shop) fd.append('shop', claim.shop);
          fd.append('amount', String(claim.amount));
          const res = await staffApi.submitPettyCash(fd);
          if (res.success) {
            syncedClaimIds.add(claim.id);
          } else {
            failedCount++;
          }
        } else {
          failedCount++;
        }
      } catch (err) {
        failedCount++;
        console.warn('[OfflineQueue] Sync claim error:', err);
      }
    }

    set((state) => ({
      offlinePunches: state.offlinePunches.map((p) =>
        syncedPunchIds.has(p.id) ? { ...p, synced: true } : p
      ),
      offlineClaims: state.offlineClaims.map((c) =>
        syncedClaimIds.has(c.id) ? { ...c, synced: true } : c
      ),
    }));

    const totalSynced = syncedPunchIds.size + syncedClaimIds.size;
    if (failedCount > 0 && totalSynced === 0) {
      showToast({
        type: 'error',
        title: 'Sync Failed',
        message: `Could not sync ${failedCount} pending item(s). Please check your connection and try again.`,
      });
    } else if (failedCount > 0) {
      showToast({
        type: 'warning',
        title: 'Partial Sync',
        message: `Synced ${totalSynced} item(s), ${failedCount} failed and remain queued.`,
      });
    } else {
      showToast({
        type: 'success',
        title: 'Sync Complete',
        message: `Synchronized ${syncedPunchIds.size} punches and ${syncedClaimIds.size} claims.`,
      });
    }
  },

  setOnlineStatus: (online) => {
    set({ isOnline: online });
    if (online) {
      const { offlinePunches, offlineClaims } = get();
      const hasPending =
        offlinePunches.some((p) => !p.synced) || offlineClaims.some((c) => !c.synced);
      if (hasPending) {
        get().syncAll();
      }
    }
  },

  clearQueue: () => {
    set({ offlinePunches: [], offlineClaims: [] });
  },
}));

// Real-time network listener using @react-native-community/netinfo
try {
  NetInfo.addEventListener((state) => {
    const isOnline = !!(state.isConnected && state.isInternetReachable !== false);
    useOfflineQueueStore.getState().setOnlineStatus(isOnline);
  });
} catch (e) {
  // Graceful fallback for simulator environments
}
