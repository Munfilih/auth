import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { APP_MODULES } from '../src/types';
import type {
  AppModuleId,
  VersionControlSettings,
  VersionModulePolicy,
} from '../src/types';
import { PortalRequestError } from './crypto';

const VERSION_CONTROL_SCHEMA_VERSION = 4;
const MODULES_ADDED_IN_VERSION_2: AppModuleId[] = [
  'sales-order',
  'sales-quotation',
  'purchase-order',
  'purchase-quotation',
  'goods-delivery',
  'goods-receipt',
  'organization-hr',
  'salary-process',
];
const MODULES_ADDED_IN_VERSION_3: AppModuleId[] = ['sales'];
const MODULES_ADDED_IN_VERSION_4: AppModuleId[] = ['settings'];

function toIsoDate(value: unknown): string | null {
  return value instanceof Timestamp ? value.toDate().toISOString() : null;
}

export function defaultVersionControlSettings(): VersionControlSettings {
  const allModules = APP_MODULES.map((module) => module.id);
  return {
    allowedModules: {
      Soft: [...allModules],
      Silver: [...allModules],
      Standard: [...allModules],
    },
    updatedAt: null,
  };
}

function parseModuleList(value: unknown): AppModuleId[] {
  if (!Array.isArray(value)) {
    throw new Error('Each app version must have a list of allowed modules.');
  }
  const modules = value.map((module) => {
    const knownModule =
      typeof module === 'string'
        ? APP_MODULES.find((known) => known.id === module)
        : undefined;
    if (!knownModule) {
      throw new Error('The module list contains an invalid module.');
    }
    return knownModule.id;
  });
  return [...new Set(modules)];
}

export async function getVersionControlSettings(
  db: Firestore
): Promise<VersionControlSettings> {
  const snapshot = await db.collection('versionControl').doc('settings').get();
  if (!snapshot.exists) return defaultVersionControlSettings();

  const data = snapshot.data();
  const source = data?.allowedModules;
  if (typeof source !== 'object' || source === null || Array.isArray(source)) {
    throw new Error('The stored version control settings are invalid.');
  }
  const modules = source as Record<string, unknown>;
  const storedSchemaVersion =
    typeof data?.moduleSchemaVersion === 'number' &&
    Number.isInteger(data.moduleSchemaVersion)
      ? data.moduleSchemaVersion
      : 1;
  const parseAllowedModules = (value: unknown) => {
    const rawList = Array.isArray(value) ? value : [];
    const parsedModules = rawList
      .map((module) =>
        typeof module === 'string'
          ? APP_MODULES.find((known) => known.id === module)?.id
          : undefined
      )
      .filter((id): id is AppModuleId => Boolean(id));
    return [
      ...new Set([
        ...parsedModules,
        ...(storedSchemaVersion < 2 ? MODULES_ADDED_IN_VERSION_2 : []),
        ...(storedSchemaVersion < 3 ? MODULES_ADDED_IN_VERSION_3 : []),
        ...(storedSchemaVersion < 4 ? MODULES_ADDED_IN_VERSION_4 : []),
      ]),
    ];
  };
  const allowedModules: VersionModulePolicy = {
    Soft: parseAllowedModules(modules.Soft),
    Silver: parseAllowedModules(modules.Silver),
    Standard: parseAllowedModules(modules.Standard),
  };
  return {
    allowedModules,
    updatedAt: toIsoDate(data?.updatedAt),
  };
}

export function parseVersionModulePolicy(value: unknown): VersionModulePolicy {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new PortalRequestError(400, 'Choose allowed modules for each app version.');
  }
  const modules = value as Record<string, unknown>;
  try {
    return {
      Soft: parseModuleList(modules.Soft),
      Silver: parseModuleList(modules.Silver),
      Standard: parseModuleList(modules.Standard),
    };
  } catch (error) {
    throw new PortalRequestError(
      400,
      error instanceof Error ? error.message : 'The module policy is invalid.'
    );
  }
}

export async function saveVersionModulePolicy(
  db: Firestore,
  allowedModules: VersionModulePolicy,
  updatedBy: string
): Promise<VersionControlSettings> {
  await db.collection('versionControl').doc('settings').set(
    {
      allowedModules,
      moduleSchemaVersion: VERSION_CONTROL_SCHEMA_VERSION,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy,
    },
    { merge: true }
  );
  const snapshot = await db.collection('versionControl').doc('settings').get();
  const data = snapshot.data();
  return {
    allowedModules,
    updatedAt: toIsoDate(data?.updatedAt),
  };
}
