import * as Keychain from 'react-native-keychain';
import { create } from './createStore';

const TUTORIAL_KEYCHAIN_SERVICE = 'ihms_emp_tutorials_v1';

interface EmployeeTutorialRecord {
  dashboardDone: boolean;
  skipAllScreens: boolean;
  screensDone: string[];
}

type TutorialStoreMap = Record<string, EmployeeTutorialRecord>;

const DEFAULT_RECORD: EmployeeTutorialRecord = {
  dashboardDone: false,
  skipAllScreens: false,
  screensDone: [],
};

interface TutorialState {
  hydratedForEmp: string | null;
  isHydrating: boolean;
  dashboardDone: boolean;
  skipAllScreens: boolean;
  screensDone: string[];

  hydrateForEmployee: (empCode: string) => Promise<void>;
  markDashboardDone: (empCode: string) => Promise<void>;
  markScreenDone: (empCode: string, screenName: string) => Promise<void>;
  skipAllTutorials: (empCode: string) => Promise<void>;
  resetInMemory: () => void;
}

async function readAllRecords(): Promise<TutorialStoreMap> {
  try {
    const creds = await Keychain.getGenericPassword({ service: TUTORIAL_KEYCHAIN_SERVICE });
    if (creds && creds.password) {
      const parsed = JSON.parse(creds.password);
      if (parsed && typeof parsed === 'object') {
        return parsed as TutorialStoreMap;
      }
    }
  } catch {
    // ignore storage read errors
  }
  return {};
}

async function writeEmployeeRecord(
  empCode: string,
  record: EmployeeTutorialRecord
): Promise<void> {
  if (!empCode) return;
  try {
    const all = await readAllRecords();
    all[empCode] = record;
    await Keychain.setGenericPassword('tutorials', JSON.stringify(all), {
      service: TUTORIAL_KEYCHAIN_SERVICE,
    });
  } catch {
    // ignore storage write errors
  }
}

export const useTutorialStore = create<TutorialState>((set, get) => ({
  hydratedForEmp: null,
  isHydrating: false,
  dashboardDone: false,
  skipAllScreens: false,
  screensDone: [],

  hydrateForEmployee: async (empCode: string) => {
    const normalized = (empCode || '').trim().toUpperCase();
    if (!normalized) return;
    if (get().hydratedForEmp === normalized || get().isHydrating) return;

    set({ isHydrating: true });
    const all = await readAllRecords();
    const rec = all[normalized] || DEFAULT_RECORD;
    set({
      hydratedForEmp: normalized,
      isHydrating: false,
      dashboardDone: Boolean(rec.dashboardDone),
      skipAllScreens: Boolean(rec.skipAllScreens),
      screensDone: Array.isArray(rec.screensDone) ? rec.screensDone : [],
    });
  },

  markDashboardDone: async (empCode: string) => {
    const normalized = (empCode || '').trim().toUpperCase();
    if (!normalized) return;
    const { skipAllScreens, screensDone } = get();
    set({ dashboardDone: true, hydratedForEmp: normalized });
    await writeEmployeeRecord(normalized, {
      dashboardDone: true,
      skipAllScreens,
      screensDone,
    });
  },

  markScreenDone: async (empCode: string, screenName: string) => {
    const normalized = (empCode || '').trim().toUpperCase();
    if (!normalized || !screenName) return;
    const { dashboardDone, skipAllScreens, screensDone } = get();
    if (screensDone.includes(screenName)) return;
    const nextScreens = [...screensDone, screenName];
    set({ screensDone: nextScreens, hydratedForEmp: normalized });
    await writeEmployeeRecord(normalized, {
      dashboardDone,
      skipAllScreens,
      screensDone: nextScreens,
    });
  },

  skipAllTutorials: async (empCode: string) => {
    const normalized = (empCode || '').trim().toUpperCase();
    if (!normalized) return;
    const { screensDone } = get();
    set({
      dashboardDone: true,
      skipAllScreens: true,
      hydratedForEmp: normalized,
    });
    await writeEmployeeRecord(normalized, {
      dashboardDone: true,
      skipAllScreens: true,
      screensDone,
    });
  },

  resetInMemory: () => {
    set({
      hydratedForEmp: null,
      isHydrating: false,
      dashboardDone: false,
      skipAllScreens: false,
      screensDone: [],
    });
  },
}));

