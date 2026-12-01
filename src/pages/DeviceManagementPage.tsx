import React, { useEffect, useMemo, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Descriptions,
  Drawer,
  Input,
  Popconfirm,
  Row,
  Space,
  Spin,
  Table,
  Tabs,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  Activity,
  Ban,
  Clock3,
  Cpu,
  History,
  Laptop,
  MonitorCog,
  ShieldCheck,
  Users,
  Plus,
} from 'lucide-react';
import type {
  DemoRequest,
  DemoSystemActivity,
  DemoSystemInfo,
  DeviceHistoryEntry,
  DeviceLicenseHistoryEntry,
  DeviceRegistrationLicense,
  DiscoveredDeviceRecord,
  HardwareInfo,
  AdminAdditionalSystemItem,
  RegisterDeviceInput,
  RegisterDeviceResult,
  RegisteredBusiness,
  RegisteredBusinessSystemCode,
} from '../types';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { StatCard } from '../components/StatCard';
import { RegisterDeviceModal } from '../components/RegisterDeviceModal';

const { Text, Title } = Typography;

const DEVICE_SECTIONS = ['all', 'active', 'registered', 'additional', 'demo', 'inactive'] as const;
type DeviceSection = (typeof DEVICE_SECTIONS)[number];
type RegistrationStatus = 'active' | 'pending_activation' | 'not_registered';
type DeviceCategory = 'registered' | 'additional' | 'demo' | 'other';

interface DeviceRecord {
  systemCode: string;
  businessName: string;
  username: string;
  appVersion: string;
  licenseNumber?: string;
  isRegistered: boolean;
  onHold?: boolean;
  category: DeviceCategory;
  registrationStatus: RegistrationStatus;
  blocked: boolean;
  registeredAt: string | null;
  activatedAt: string | null;
  firstActivatedAt: string | null;
  lastLoggedInAt: string | null;
  systemInfo?: DemoSystemInfo;
  deviceHistory: DeviceHistoryEntry[];
  licenseHistory: DeviceLicenseHistoryEntry[];
  demoRequest?: DemoRequest;
  additionalSystem?: AdminAdditionalSystemItem;
  discovered?: DiscoveredDeviceRecord;
}

interface RegisterDeviceTarget {
  systemCode?: string;
  demoRequestId?: string;
}

interface DeviceManagementPageProps {
  businesses: RegisteredBusiness[];
  additionalSystems: AdminAdditionalSystemItem[];
  demoRequests: DemoRequest[];
  blockedSystemCodes: string[];
  discoveredDevices?: DiscoveredDeviceRecord[];
  loading: boolean;
  onLoadActivity: (systemCode: string) => Promise<DemoSystemActivity>;
  onToggleBlock: (systemCode: string, blocked: boolean) => Promise<void>;
  onLoadRegistrationLicenses: () => Promise<DeviceRegistrationLicense[]>;
  onRegisterDevice: (input: RegisterDeviceInput) => Promise<RegisterDeviceResult>;
}

function requestDate(request: DemoRequest): string {
  return request.redeemedAt || request.reviewedAt || request.requestedAt || '';
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date)
    : '—';
}

function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let amount = Math.max(0, bytes);
  let unitIndex = 0;
  while (amount >= 1024 && unitIndex < units.length - 1) {
    amount /= 1024;
    unitIndex += 1;
  }
  return `${amount.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
}

function demoDeviceStatus(request: DemoRequest | undefined, discovered?: DiscoveredDeviceRecord): string {
  if (request) {
    if (request.deactivatedAt) return 'Deactivated';
    if (request.status === 'pending') return 'Pending Approval';
    if (request.status === 'rejected') return 'Rejected';
    if (request.status === 'approved' && !request.keyUsed) return 'Awaiting Activation';
    if (request.expiresAt && Date.parse(request.expiresAt) <= Date.now()) return 'Expired';
    return 'Active';
  }
  if (discovered) {
    if (discovered.revoked) return 'Deactivated';
    if (discovered.expiresAt) {
      return Date.parse(discovered.expiresAt) <= Date.now() ? 'Expired' : 'Active';
    }
    return 'Inactive';
  }
  return 'Inactive';
}

function getDeviceStatus(device: DeviceRecord): string {
  if (device.category === 'additional' && device.additionalSystem) {
    if (device.additionalSystem.status === 'blocked') return 'Blocked';
    if (device.onHold) return 'On Hold';
    if (device.additionalSystem.status === 'active') return 'Active';
    if (device.additionalSystem.status === 'pending_activation') return 'Awaiting Activation';
    return 'Pending Approval';
  }
  if (device.category === 'additional') {
    return demoDeviceStatus(device.demoRequest, device.discovered);
  }
  if (device.isRegistered) {
    if (device.onHold) return 'On Hold';
    return registrationLabel(device.registrationStatus);
  }
  return demoDeviceStatus(device.demoRequest, device.discovered);
}

function isDeviceActive(device: DeviceRecord): boolean {
  if (device.blocked || device.onHold) return false;
  return getDeviceStatus(device) === 'Active';
}

function registrationLabel(status: RegistrationStatus): string {
  if (status === 'active') return 'Active';
  if (status === 'pending_activation') return 'Pending activation';
  return 'Not registered';
}

function registrationStatusLabel(device: DeviceRecord): string {
  return device.category === 'additional' ? getDeviceStatus(device) : registrationLabel(device.registrationStatus);
}

function deviceTypeLabel(device: DeviceRecord): string {
  if (device.category === 'additional') return 'Additional System';
  if (device.category === 'registered') return 'Registered';
  if (device.category === 'demo') return 'Demo';
  return 'Unregistered';
}

function licenseLabel(device: DeviceRecord): string {
  if (device.category === 'additional') return 'Additional System';
  if (device.isRegistered) return device.licenseNumber || 'Legacy License';
  if (device.category === 'demo') {
    return device.demoRequest?.requestType === 'extension' ? 'Demo Extension' : 'Demo License';
  }
  return 'Unlicensed';
}

function buildDevices(
  businesses: RegisteredBusiness[],
  additionalSystems: AdminAdditionalSystemItem[],
  demoRequests: DemoRequest[],
  blockedSystemCodes: string[],
  discoveredDevices: DiscoveredDeviceRecord[]
): DeviceRecord[] {
  const devices = new Map<string, DeviceRecord>();
  const blockedCodes = new Set(blockedSystemCodes.map((systemCode) => systemCode.trim().toUpperCase()));
  const discoveredByCode = new Map<string, DiscoveredDeviceRecord>();
  discoveredDevices.forEach((record) => {
    const code = record.systemCode.trim().toUpperCase();
    if (code) discoveredByCode.set(code, record);
  });

  // Sort all demo requests newest-first (prioritize approved & keyUsed when timestamps tie)
  const sortedDemoRequests = [...demoRequests].sort((left, right) => {
    const dateDiff = requestDate(right).localeCompare(requestDate(left));
    if (dateDiff !== 0) return dateDiff;
    const rank = (r: DemoRequest) => (r.status === 'approved' && r.keyUsed ? 2 : r.status === 'approved' ? 1 : 0);
    return rank(right) - rank(left);
  });

  // 1. All registered business devices (active, pending activation, on hold)
  businesses.forEach((business) => {
    business.systemCodes.forEach((system: RegisteredBusinessSystemCode) => {
      const systemCode = system.systemCode.trim().toUpperCase();
      if (!systemCode) return;
      const discovered = discoveredByCode.get(systemCode);
      devices.set(systemCode, {
        systemCode,
        businessName: business.businessName,
        username: business.username,
        appVersion: business.appVersion,
        licenseNumber: business.licenseNumber,
        isRegistered: true,
        onHold: business.onHold === true,
        category: 'registered',
        registrationStatus: system.status,
        blocked: false,
        registeredAt: system.registeredAt,
        activatedAt: system.activatedAt,
        firstActivatedAt: system.firstActivatedAt || system.activatedAt,
        lastLoggedInAt: discovered?.lastLoggedInAt || null,
        systemInfo: discovered?.systemInfo,
        deviceHistory: system.deviceHistory,
        licenseHistory: system.licenseHistory.length
          ? system.licenseHistory
          : [{
              licenseType: 'commercial',
              label: business.businessName,
              appVersion: business.appVersion,
              assignedAt: system.registeredAt,
              activatedAt: system.activatedAt,
              expiresAt: null,
              endedAt: null,
            }],
        discovered,
      });
    });
  });

  // 2. All demo requests (active, expired, deactivated, pending approval, awaiting activation, rejected)
  sortedDemoRequests.forEach((request) => {
    const systemCode = request.systemCode.trim().toUpperCase();
    if (!systemCode) return;
    const discovered = discoveredByCode.get(systemCode);
    const existing = devices.get(systemCode);
    if (existing) {
      if (!existing.demoRequest) {
        existing.demoRequest = request;
      }
      if (!existing.lastLoggedInAt && request.lastLoggedInAt) {
        existing.lastLoggedInAt = request.lastLoggedInAt;
      }
      if (!existing.systemInfo && request.systemInfo) {
        existing.systemInfo = request.systemInfo;
      }
      if (request.registeredSystem) {
        existing.isRegistered = true;
        existing.category = 'registered';
        existing.registrationStatus =
          request.registrationStatus || existing.registrationStatus;
      }
      return;
    }

    devices.set(systemCode, {
      systemCode,
      businessName: request.businessName || request.requestedBy || 'Demo device',
      username: request.requestedBy,
      appVersion: request.appVersion || request.registeredVersion || discovered?.appVersion || 'Standard',
      isRegistered: request.registeredSystem,
      category: request.deviceKind === 'additional-system'
        ? 'additional'
        : request.registeredSystem ? 'registered' : 'demo',
      registrationStatus: request.registeredSystem
        ? request.registrationStatus || 'active'
        : 'not_registered',
      blocked: false,
      registeredAt: null,
      activatedAt: request.redeemedAt || discovered?.activatedAt || null,
      firstActivatedAt: request.firstActivatedAt || request.redeemedAt || discovered?.firstActivatedAt || null,
      lastLoggedInAt: request.lastLoggedInAt || discovered?.lastLoggedInAt || null,
      systemInfo: request.systemInfo || discovered?.systemInfo,
      deviceHistory: request.deviceHistory.length ? request.deviceHistory : discovered?.deviceHistory || [],
      licenseHistory: request.licenseHistory.length ? request.licenseHistory : discovered?.licenseHistory || [],
      demoRequest: request,
      discovered,
    });
  });

  const businessesById = new Map(businesses.map((business) => [business.id, business]));
  additionalSystems.forEach((additionalSystem) => {
    const systemCode = additionalSystem.clientSystemCode.trim().toUpperCase();
    if (!systemCode) return;
    const business = businessesById.get(additionalSystem.businessId);
    const discovered = discoveredByCode.get(systemCode);
    const existing = devices.get(systemCode);
    if (existing) {
      if (existing.category === 'registered') return;
      existing.category = 'additional';
      existing.isRegistered = false;
      existing.additionalSystem = additionalSystem;
      existing.businessName = additionalSystem.businessName;
      existing.username = business?.username || existing.username;
      existing.appVersion = business?.appVersion || existing.appVersion;
      existing.licenseNumber = business?.licenseNumber || existing.licenseNumber;
      existing.onHold = business?.onHold === true;
      existing.registrationStatus =
        additionalSystem.status === 'active' ? 'active' : 'pending_activation';
      existing.blocked = additionalSystem.status === 'blocked';
      existing.registeredAt = additionalSystem.requestedAt;
      existing.activatedAt = additionalSystem.activatedAt;
      existing.firstActivatedAt = additionalSystem.activatedAt;
      existing.discovered = discovered || existing.discovered;
      return;
    }

    devices.set(systemCode, {
      systemCode,
      businessName: additionalSystem.businessName,
      username: business?.username || '',
      appVersion: business?.appVersion || discovered?.appVersion || 'Standard',
      licenseNumber: business?.licenseNumber,
      isRegistered: false,
      onHold: business?.onHold === true,
      category: 'additional',
      registrationStatus: additionalSystem.status === 'active' ? 'active' : 'pending_activation',
      blocked: additionalSystem.status === 'blocked',
      registeredAt: additionalSystem.requestedAt,
      activatedAt: additionalSystem.activatedAt,
      firstActivatedAt: additionalSystem.activatedAt,
      lastLoggedInAt: discovered?.lastLoggedInAt || null,
      systemInfo: discovered?.systemInfo,
      deviceHistory: discovered?.deviceHistory || [],
      licenseHistory: discovered?.licenseHistory || [],
      additionalSystem,
      discovered,
    });
  });

  // 3. Any other discovered devices from telemetry or demoLicenses (inactive, revoked, unregistered)
  discoveredByCode.forEach((discovered, systemCode) => {
    if (devices.has(systemCode)) return;
    const hasDemoLicense = Boolean(discovered.expiresAt || discovered.activatedAt || discovered.revoked);
    devices.set(systemCode, {
      systemCode,
      businessName: discovered.systemInfo?.hostname || (hasDemoLicense ? 'Demo device' : 'Unregistered device'),
      username: '',
      appVersion: discovered.appVersion || 'Standard',
      isRegistered: false,
      category: hasDemoLicense ? 'demo' : 'other',
      registrationStatus: 'not_registered',
      blocked: false,
      registeredAt: null,
      activatedAt: discovered.activatedAt,
      firstActivatedAt: discovered.firstActivatedAt,
      lastLoggedInAt: discovered.lastLoggedInAt,
      systemInfo: discovered.systemInfo,
      deviceHistory: discovered.deviceHistory,
      licenseHistory: discovered.licenseHistory,
      discovered,
    });
  });

  // 4. Any blocked system codes not yet present
  blockedCodes.forEach((systemCode) => {
    if (!systemCode || devices.has(systemCode)) return;
    devices.set(systemCode, {
      systemCode,
      businessName: 'Blocked device',
      username: '',
      appVersion: 'Standard',
      isRegistered: false,
      category: 'other',
      registrationStatus: 'not_registered',
      blocked: true,
      registeredAt: null,
      activatedAt: null,
      firstActivatedAt: null,
      lastLoggedInAt: null,
      deviceHistory: [],
      licenseHistory: [],
    });
  });

  return [...devices.values()]
    .map((device) => ({ ...device, blocked: device.blocked || blockedCodes.has(device.systemCode) }))
    .sort((left, right) => {
      const leftActive = isDeviceActive(left) ? 0 : 1;
      const rightActive = isDeviceActive(right) ? 0 : 1;
      if (leftActive !== rightActive) return leftActive - rightActive;
      return left.businessName.localeCompare(right.businessName);
    });
}

function statusColor(status: string): string {
  if (status === 'Active') return 'green';
  if (status === 'Pending activation' || status === 'Pending Approval' || status === 'Awaiting Activation') {
    return 'orange';
  }
  if (
    status === 'Expired' ||
    status === 'Deactivated' ||
    status === 'Rejected' ||
    status === 'On Hold' ||
    status === 'Blocked'
  ) {
    return 'red';
  }
  return 'default';
}

function deviceHistoryLabel(event: string): string {
  const labels: Record<string, string> = {
    first_activation: 'First Activation',
    registered: 'Registered',
    registered_to_commercial_license: 'Assigned to Commercial License',
    commercial_activated: 'Commercial License Activated',
    demo_extended: 'Demo Extended',
    system_code_replaced: 'System Code Replaced',
  };
  return labels[event] || event.replace(/_/g, ' ');
}

interface CombinedDeviceHistoryItem {
  at: string | null;
  title: string;
  mode?: 'Demo' | 'Licensed';
  details: string;
  color: string;
}

function combineDeviceHistory(device: DeviceRecord): CombinedDeviceHistoryItem[] {
  const deviceEntries = device.deviceHistory.map((entry) => ({
    at: entry.at,
    title: deviceHistoryLabel(entry.event),
    mode: entry.source === 'demo'
      ? 'Demo' as const
      : entry.source === 'commercial' || entry.source === 'registered'
        ? 'Licensed' as const
        : undefined,
    details: entry.businessName || '',
    color: entry.source === 'demo' ? 'blue' : 'green',
  }));
  const licenseEntries = device.licenseHistory.map((entry) => ({
    at: entry.assignedAt || entry.activatedAt || entry.endedAt || entry.expiresAt,
    title: entry.label,
    mode: entry.licenseType === 'demo' ? 'Demo' as const : 'Licensed' as const,
    details: [
      entry.appVersion,
      entry.activatedAt ? `Activated ${formatDate(entry.activatedAt)}` : '',
      entry.endedAt ? `Ended ${formatDate(entry.endedAt)}` : '',
      !entry.endedAt && entry.expiresAt ? `Expires ${formatDate(entry.expiresAt)}` : '',
    ].filter(Boolean).join(' · '),
    color: entry.endedAt ? 'gray' : entry.licenseType === 'demo' ? 'blue' : 'green',
  }));

  return [...deviceEntries, ...licenseEntries].sort((left, right) => {
    const leftTime = left.at ? Date.parse(left.at) : 0;
    const rightTime = right.at ? Date.parse(right.at) : 0;
    return (Number.isFinite(leftTime) ? leftTime : 0) - (Number.isFinite(rightTime) ? rightTime : 0);
  });
}

export const DeviceManagementPage: React.FC<DeviceManagementPageProps> = ({
  businesses,
  additionalSystems,
  demoRequests,
  blockedSystemCodes,
  discoveredDevices = [],
  loading,
  onLoadActivity,
  onToggleBlock,
  onLoadRegistrationLicenses,
  onRegisterDevice,
}) => {
  const [section, setSection] = useState<DeviceSection>('all');
  const [search, setSearch] = useState('');
  const [selectedDevice, setSelectedDevice] = useState<DeviceRecord | null>(null);
  const [activity, setActivity] = useState<DemoSystemActivity | null>(null);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState('');
  const [loginHistoryOpen, setLoginHistoryOpen] = useState(false);
  const [deviceHistoryOpen, setDeviceHistoryOpen] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [blockError, setBlockError] = useState('');
  const [registerDeviceTarget, setRegisterDeviceTarget] = useState<RegisterDeviceTarget | null>(null);

  const devices = useMemo(
    () => buildDevices(businesses, additionalSystems, demoRequests, blockedSystemCodes, discoveredDevices),
    [businesses, additionalSystems, demoRequests, blockedSystemCodes, discoveredDevices]
  );
  const counts = useMemo(
    () => ({
      active: devices.filter((device) => isDeviceActive(device)).length,
      registered: devices.filter((device) => device.category === 'registered').length,
      additional: devices.filter((device) => device.category === 'additional').length,
      demo: devices.filter((device) => device.category === 'demo').length,
      inactive: devices.filter((device) => !isDeviceActive(device)).length,
    }),
    [devices]
  );

  const filteredDevices = useMemo(() => {
    const query = search.trim().toLowerCase();
    return devices.filter((device) => {
      if (section === 'active' && !isDeviceActive(device)) return false;
      if (section === 'registered' && device.category !== 'registered') return false;
      if (section === 'additional' && device.category !== 'additional') return false;
      if (section === 'demo' && device.category !== 'demo') return false;
      if (section === 'inactive' && isDeviceActive(device)) return false;
      if (!query) return true;
      return [
        device.systemCode,
        device.businessName,
        device.username,
        device.appVersion,
        getDeviceStatus(device),
        deviceTypeLabel(device),
        device.systemInfo?.hostname,
        device.demoRequest?.hardwareInfo?.hostname,
        device.demoRequest?.hardwareInfo?.deviceModel,
        device.additionalSystem?.primarySystemCode,
        device.additionalSystem?.terminalName,
      ].some((value) => value?.toLowerCase().includes(query));
    });
  }, [devices, search, section]);

  useEffect(() => {
    if (!selectedDevice || !loginHistoryOpen) {
      if (!selectedDevice) {
        setActivity(null);
        setActivityError('');
      }
      setActivityLoading(false);
      return;
    }

    let active = true;
    setActivity(null);
    setActivityError('');
    setActivityLoading(true);
    void onLoadActivity(selectedDevice.systemCode)
      .then((result) => {
        if (active) setActivity(result);
      })
      .catch((error: unknown) => {
        if (active) {
          setActivityError(error instanceof Error ? error.message : 'Failed to load device activity.');
        }
      })
      .finally(() => {
        if (active) setActivityLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedDevice?.systemCode, loginHistoryOpen, onLoadActivity]);

  const openDevice = (device: DeviceRecord) => {
    setLoginHistoryOpen(false);
    setDeviceHistoryOpen(false);
    setActivity(null);
    setActivityError('');
    setSelectedDevice(device);
  };

  const closeDevice = () => {
    setLoginHistoryOpen(false);
    setDeviceHistoryOpen(false);
    setBlockError('');
    setSelectedDevice(null);
  };

  const toggleSelectedDeviceBlock = async () => {
    if (!selectedDevice) return;
    const nextBlocked = !selectedDevice.blocked;
    setBlockBusy(true);
    setBlockError('');
    try {
      await onToggleBlock(selectedDevice.systemCode, nextBlocked);
      setSelectedDevice((current) => current
        ? {
            ...current,
            blocked: nextBlocked,
            additionalSystem: current.additionalSystem
              ? {
                  ...current.additionalSystem,
                  status: nextBlocked
                    ? 'blocked'
                    : current.additionalSystem.activatedAt
                      ? 'active'
                      : 'pending_activation',
                }
              : undefined,
          }
        : current);
    } catch (error) {
      setBlockError(error instanceof Error ? error.message : 'Could not update the device block status.');
    } finally {
      setBlockBusy(false);
    }
  };

  const columns: ColumnsType<DeviceRecord> = [
    {
      title: 'System Code',
      dataIndex: 'systemCode',
      key: 'systemCode',
      render: (systemCode: string) => <code style={{ color: '#7c3aed', fontWeight: 700 }}>{systemCode}</code>,
    },
    {
      title: 'Device Type',
      key: 'deviceType',
      render: (_, device) => (
        <Tag color={
          device.category === 'registered' ? 'purple'
            : device.category === 'additional' ? 'cyan'
              : device.category === 'demo' ? 'blue' : 'default'
        }>
          {deviceTypeLabel(device)}
        </Tag>
      ),
    },
    {
      title: 'Registration Status',
      key: 'registrationStatus',
      render: (_, device) => (
        <Tag color={statusColor(registrationStatusLabel(device))}>
          {registrationStatusLabel(device)}
        </Tag>
      ),
    },
    {
      title: 'Under License',
      key: 'license',
      render: (_, device) => (
        device.isRegistered && device.licenseNumber
          ? <code style={{ color: '#6d28d9', fontWeight: 600 }}>{device.licenseNumber}</code>
          : <Tag color={device.category === 'demo' ? 'blue' : 'default'}>{licenseLabel(device)}</Tag>
      ),
    },
    {
      title: 'Business Name',
      dataIndex: 'businessName',
      key: 'businessName',
    },
    {
      title: 'Device Status',
      key: 'deviceStatus',
      render: (_, device) => {
        const status = getDeviceStatus(device);
        return <Tag color={statusColor(status)}>{status}</Tag>;
      },
    },
    {
      title: 'System Access',
      key: 'systemAccess',
      render: (_, device) => (
        <Tag color={device.blocked ? 'red' : 'green'}>
          {device.blocked ? 'Blocked' : 'Allowed'}
        </Tag>
      ),
    },
    {
      title: 'Last Login',
      key: 'lastLoggedInAt',
      render: (_, device) => formatDate(device.lastLoggedInAt || device.demoRequest?.lastLoggedInAt),
    },
  ];

  const sections = [
    { key: 'all', label: `All Devices (${devices.length})` },
    { key: 'active', label: `Active (${counts.active})` },
    { key: 'registered', label: `Registered (${counts.registered})` },
    { key: 'additional', label: `Additional Systems (${counts.additional})` },
    { key: 'demo', label: `Demo (${counts.demo})` },
    { key: 'inactive', label: `Inactive / Other (${counts.inactive})` },
  ];
  const selectedHardware: HardwareInfo | undefined = selectedDevice?.demoRequest?.hardwareInfo;
  const selectedSystemInfo = activity?.systemInfo || selectedDevice?.systemInfo || selectedDevice?.demoRequest?.systemInfo;
  const selectedHistory = selectedDevice ? combineDeviceHistory(selectedDevice) : [];
  const deviceStatus = selectedDevice ? getDeviceStatus(selectedDevice) : '';
  const selectedIsAdditionalSystem = selectedDevice?.category === 'additional';

  return (
    <div>
      <PageHeader
        title="Device Management"
        subtitle="Review all known devices — active, demo, inactive, pending, blocked, and unregistered systems."
        eyebrow="Device Operations"
        icon={MonitorCog}
        extra={
          <Button type="primary" icon={<Plus size={15} />} onClick={() => setRegisterDeviceTarget({})}>
            Register Device
          </Button>
        }
      />

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={24} sm={12} lg={6}>
          <StatCard title="Total Devices" value={devices.length} icon={Laptop} iconColor="#7c3aed" iconBg="#f5f3ff" onClick={() => setSection('all')} />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard title="Active" value={counts.active} icon={ShieldCheck} iconColor="#059669" iconBg="#ecfdf5" onClick={() => setSection('active')} />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard title="Demo" value={counts.demo} icon={Users} iconColor="#0284c7" iconBg="#f0f9ff" onClick={() => setSection('demo')} />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard title="Inactive / Other" value={counts.inactive} icon={Ban} iconColor="#dc2626" iconBg="#fef2f2" onClick={() => setSection('inactive')} />
        </Col>
      </Row>

      <Card style={{ borderRadius: 12, border: '1px solid #e2e8f0' }}>
        <Space direction="vertical" size={14} style={{ display: 'flex' }}>
          <Tabs
            activeKey={section}
            items={sections}
            onChange={(key) => {
              const next = DEVICE_SECTIONS.find((candidate) => candidate === key);
              if (next) setSection(next);
            }}
          />
          <Input.Search
            allowClear
            placeholder="Search system code, business, device, or screen mode"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            style={{ maxWidth: 460 }}
          />
          {devices.length === 0 && !loading ? (
            <EmptyState
              title="No registered or activated demo devices"
              description="Registered POS systems and activated demo systems will appear here."
            />
          ) : (
            <Table<DeviceRecord>
              rowKey="systemCode"
              columns={columns}
              dataSource={filteredDevices}
              loading={loading}
              pagination={{ pageSize: 10, showSizeChanger: false }}
              scroll={{ x: 1250 }}
              onRow={(device) => ({
                onClick: () => openDevice(device),
                style: { cursor: 'pointer' },
              })}
              locale={{ emptyText: 'No devices match this section.' }}
            />
          )}
        </Space>
      </Card>

      <Drawer
        title={selectedDevice ? `Device · ${selectedDevice.systemCode}` : 'Device Details'}
        open={Boolean(selectedDevice)}
        onClose={closeDevice}
        width={680}
      >
        {selectedDevice && (
          <Space direction="vertical" size={22} style={{ display: 'flex' }}>
            <section>
              <Title level={5}>Device and Registration</Title>
              <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
                <Descriptions.Item label="Business / Requester">{selectedDevice.businessName}</Descriptions.Item>
                <Descriptions.Item label="POS Username">{selectedDevice.username || '—'}</Descriptions.Item>
                <Descriptions.Item label="System Code"><code>{selectedDevice.systemCode}</code></Descriptions.Item>
                <Descriptions.Item label="Device Type">{deviceTypeLabel(selectedDevice)}</Descriptions.Item>
                <Descriptions.Item label={selectedDevice.isRegistered ? 'License Number' : 'License'}>
                  {selectedDevice.isRegistered && selectedDevice.licenseNumber
                    ? <code>{selectedDevice.licenseNumber}</code>
                    : licenseLabel(selectedDevice)}
                </Descriptions.Item>
                {selectedIsAdditionalSystem && (
                  <>
                    <Descriptions.Item label="Primary Server">
                      <code>
                        {selectedDevice.additionalSystem?.primarySystemCode ||
                          selectedDevice.demoRequest?.primarySystemCode ||
                          '—'}
                      </code>
                    </Descriptions.Item>
                    <Descriptions.Item label="Terminal Name">
                      {selectedDevice.additionalSystem?.terminalName ||
                        selectedDevice.demoRequest?.terminalName ||
                        '—'}
                    </Descriptions.Item>
                  </>
                )}
                <Descriptions.Item label={selectedIsAdditionalSystem ? 'System Role' : 'Activated Mode'}>
                  <Tag color={selectedIsAdditionalSystem ? 'cyan' : selectedDevice.isRegistered ? 'green' : 'blue'}>
                    {selectedIsAdditionalSystem
                      ? 'Additional System'
                      : selectedDevice.isRegistered ? 'Licensed' : 'Demo'}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Software Edition">{selectedDevice.appVersion}</Descriptions.Item>
                <Descriptions.Item label="Registration Status">
                  <Tag color={statusColor(registrationStatusLabel(selectedDevice))}>
                    {registrationStatusLabel(selectedDevice)}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Device Status">
                  <Tag color={statusColor(deviceStatus)}>{deviceStatus}</Tag>
                </Descriptions.Item>
                <Descriptions.Item label="System Access">
                  <Tag color={selectedDevice.blocked ? 'red' : 'green'}>
                    {selectedDevice.blocked ? 'Blocked' : 'Allowed'}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Registered On">{formatDate(selectedDevice.registeredAt)}</Descriptions.Item>
                <Descriptions.Item label="First Activated On">
                  {formatDate(
                    selectedDevice.firstActivatedAt ||
                    selectedDevice.activatedAt ||
                    selectedDevice.demoRequest?.firstActivatedAt ||
                    selectedDevice.demoRequest?.redeemedAt
                  )}
                </Descriptions.Item>
                {!selectedIsAdditionalSystem && (
                  <Descriptions.Item label="Demo Expiration">
                    {formatDate(selectedDevice.demoRequest?.expiresAt)}
                  </Descriptions.Item>
                )}
                <Descriptions.Item label="Last Login">
                  {formatDate(activity?.lastLoggedInAt || selectedDevice.demoRequest?.lastLoggedInAt)}
                </Descriptions.Item>
              </Descriptions>
            </section>

            <section>
              <Title level={5}><Laptop size={16} style={{ marginRight: 8 }} />Hardware Profile</Title>
              <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
                <Descriptions.Item label="Manufacturer">{selectedHardware?.deviceManufacturer || '—'}</Descriptions.Item>
                <Descriptions.Item label="Model">{selectedHardware?.deviceModel || '—'}</Descriptions.Item>
                <Descriptions.Item label="Hostname">{selectedHardware?.hostname || selectedSystemInfo?.hostname || '—'}</Descriptions.Item>
                <Descriptions.Item label="Operating System">
                  {selectedHardware?.osCaption || selectedHardware?.osPlatform || selectedSystemInfo?.osPlatform || '—'}
                </Descriptions.Item>
                <Descriptions.Item label="OS Release">
                  {selectedHardware?.osRelease || selectedSystemInfo?.osRelease || '—'}
                </Descriptions.Item>
                <Descriptions.Item label="Architecture">{selectedSystemInfo?.architecture || '—'}</Descriptions.Item>
                <Descriptions.Item label="Processor">{selectedHardware?.cpuModel || selectedSystemInfo?.cpuModel || '—'}</Descriptions.Item>
                <Descriptions.Item label="CPU Cores">
                  {selectedHardware?.cpuCores || selectedSystemInfo?.cpuCores || '—'}
                </Descriptions.Item>
                <Descriptions.Item label="Memory">
                  {selectedHardware?.totalMemoryGb || selectedSystemInfo?.totalMemoryGb
                    ? `${selectedHardware?.totalMemoryGb || selectedSystemInfo?.totalMemoryGb} GB`
                    : '—'}
                </Descriptions.Item>
                <Descriptions.Item label="BIOS Serial">{selectedHardware?.biosSerial || '—'}</Descriptions.Item>
              </Descriptions>
            </section>

            <section>
              <Title level={5}>Device Actions</Title>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {!selectedDevice.isRegistered && !selectedIsAdditionalSystem && (
                  <Button
                    type="primary"
                    size="small"
                    block
                    icon={<Plus size={14} />}
                    style={{ flex: '1 1 155px' }}
                    onClick={() => {
                      setRegisterDeviceTarget({
                        systemCode: selectedDevice.systemCode,
                        ...(selectedDevice.demoRequest?.keyUsed
                          ? { demoRequestId: selectedDevice.demoRequest.id }
                          : {}),
                      });
                    }}
                  >
                    Register this Device
                  </Button>
                )}
                <div style={{ flex: '1 1 155px' }}>
                  <Popconfirm
                    title={selectedDevice.blocked ? 'Unblock this system code?' : 'Block this system code?'}
                    description={
                      selectedDevice.blocked
                        ? 'This device will be allowed to sign in again.'
                        : 'This device will be prevented from signing in.'
                    }
                    okText={selectedDevice.blocked ? 'Unblock' : 'Block'}
                    cancelText="Cancel"
                    okButtonProps={{ danger: !selectedDevice.blocked, loading: blockBusy }}
                    onConfirm={() => void toggleSelectedDeviceBlock()}
                  >
                    <Button
                      type={selectedDevice.blocked ? 'primary' : 'default'}
                      size="small"
                      block
                      danger={!selectedDevice.blocked}
                      loading={blockBusy}
                      disabled={blockBusy}
                    >
                      {selectedDevice.blocked ? 'Unblock System Code' : 'Block System Code'}
                    </Button>
                  </Popconfirm>
                </div>
                <Button
                  type={loginHistoryOpen ? 'primary' : 'default'}
                  size="small"
                  block
                  icon={<History size={14} />}
                  aria-expanded={loginHistoryOpen}
                  style={{ flex: '1 1 155px' }}
                  loading={activityLoading}
                  onClick={() => setLoginHistoryOpen((open) => !open)}
                >
                  {loginHistoryOpen ? 'Hide Login History' : 'View Login History'}
                </Button>
                <Button
                  type={deviceHistoryOpen ? 'primary' : 'default'}
                  size="small"
                  block
                  icon={<History size={14} />}
                  aria-expanded={deviceHistoryOpen}
                  style={{ flex: '1 1 190px' }}
                  onClick={() => setDeviceHistoryOpen((open) => !open)}
                >
                  {deviceHistoryOpen ? 'Hide Device & License History' : 'View Device & License History'}
                </Button>
              </div>
              {blockError && <Text type="danger" style={{ display: 'block', marginTop: 8 }}>{blockError}</Text>}
            </section>

            {deviceHistoryOpen && (
              <section>
                <Title level={5}>Device &amp; License History</Title>
                {selectedHistory.length ? (
                  <Timeline
                    items={selectedHistory.map((entry) => ({
                      color: entry.color,
                      content: (
                        <div>
                          <Space size={8} wrap>
                            <Text strong>{entry.title}</Text>
                            {entry.mode && (
                              <Tag color={entry.mode === 'Licensed' ? 'green' : 'blue'}>
                                {entry.mode}
                              </Tag>
                            )}
                          </Space>
                          <div style={{ color: '#64748b', fontSize: 12 }}>
                            {formatDate(entry.at)}
                            {entry.details ? ` · ${entry.details}` : ''}
                          </div>
                        </div>
                      ),
                    }))}
                  />
                ) : (
                  <Text type="secondary">No device or license history has been recorded.</Text>
                )}
              </section>
            )}

            {loginHistoryOpen && (
              <section>
                <Title level={5}><Activity size={16} style={{ marginRight: 8 }} />Login History</Title>
                {activityLoading ? (
                  <div style={{ padding: 24, textAlign: 'center' }}><Spin /></div>
                ) : activityError ? (
                  <Text type="danger">{activityError}</Text>
                ) : activity ? (
                  <>
                    <Space size={18} wrap style={{ marginBottom: 12 }}>
                      <Text><Clock3 size={14} style={{ marginRight: 5 }} />{activity.totalLogins} logins</Text>
                      <Text><Cpu size={14} style={{ marginRight: 5 }} />{activity.totalStatusChecks} status checks</Text>
                      <Text>Traffic: {formatBytes(activity.networkBytesReceived + activity.networkBytesSent)}</Text>
                    </Space>
                    {activity.recentLogins.length ? (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {activity.recentLogins.map((login) => (
                          <Card key={login.id} size="small" bodyStyle={{ padding: '10px 12px' }}>
                            <Space align="start" style={{ width: '100%', justifyContent: 'space-between' }}>
                              <div>
                                <Text strong>{formatDate(login.loggedInAt)}</Text>
                                <div style={{ color: '#64748b', fontSize: 12 }}>
                                  {login.systemInfo?.hostname || 'Unknown device'}
                                  {login.systemInfo?.osPlatform ? ` · ${login.systemInfo.osPlatform}` : ''}
                                </div>
                              </div>
                              <Text type="secondary">
                                {formatBytes(login.networkBytesReceived + login.networkBytesSent)}
                              </Text>
                            </Space>
                          </Card>
                        ))}
                      </div>
                    ) : (
                      <EmptyState
                        icon={History}
                        title="No login history"
                        description="No login events have been recorded for this device."
                      />
                    )}
                    {activity.recentLogins.length >= 50 && (
                      <Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 11 }}>
                        Showing the latest 50 login events.
                      </Text>
                    )}
                  </>
                ) : !activityLoading ? (
                  <Text type="secondary">No activity data is available for this device.</Text>
                ) : null}
              </section>
            )}
          </Space>
        )}
      </Drawer>

      <RegisterDeviceModal
        open={Boolean(registerDeviceTarget)}
        onClose={() => setRegisterDeviceTarget(null)}
        demoRequests={demoRequests}
        discoveredDevices={discoveredDevices}
        excludedSystemCodes={[
          ...businesses.flatMap((business) => business.systemCodes.map((entry) => entry.systemCode)),
          ...additionalSystems.map((entry) => entry.clientSystemCode),
          ...blockedSystemCodes,
        ]}
        onLoadLicenses={onLoadRegistrationLicenses}
        onRegister={async (input) => {
          const result = await onRegisterDevice({
            ...input,
            ...(registerDeviceTarget?.demoRequestId
              ? { demoRequestId: registerDeviceTarget.demoRequestId }
              : {}),
          });
          if (result.convertedFromDemo || selectedDevice?.systemCode === result.systemCode) {
            closeDevice();
          }
          return result;
        }}
        initialSystemCode={registerDeviceTarget?.systemCode}
        demoRequestId={registerDeviceTarget?.demoRequestId}
      />
    </div>
  );
};
