import React, { useMemo, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Input,
  Popconfirm,
  Row,
  Select,
  Space,
  Table,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  Ban,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Monitor,
  Play,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { AdminAdditionalSystemItem } from '../types';
import { PageHeader } from '../components/PageHeader';
import { StatCard } from '../components/StatCard';

const { Text } = Typography;

function formatDate(value: string | null): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}

interface AdditionalSystemsPageProps {
  items: AdminAdditionalSystemItem[];
  loading: boolean;
  busy: boolean;
  onOpenBusiness: (businessId: string) => void;
  onUpdateAdditionalSystem: (
    businessId: string,
    clientSystemCode: string,
    input: { action: 'approve' | 'block' | 'unblock' | 'regenerate-key'; terminalName?: string }
  ) => Promise<{ activationKey?: string }>;
  onRemoveAdditionalSystem: (businessId: string, clientSystemCode: string) => Promise<void>;
}

export const AdditionalSystemsPage: React.FC<AdditionalSystemsPageProps> = ({
  items,
  loading,
  busy,
  onOpenBusiness,
  onUpdateAdditionalSystem,
  onRemoveAdditionalSystem,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [issuedKeyBanner, setIssuedKeyBanner] = useState<{
    businessName: string;
    code: string;
    key: string;
  } | null>(null);

  const pendingCount = useMemo(() => items.filter((i) => i.status === 'pending').length, [items]);
  const awaitingCount = useMemo(
    () => items.filter((i) => i.status === 'pending_activation').length,
    [items]
  );
  const activeCount = useMemo(() => items.filter((i) => i.status === 'active').length, [items]);
  const blockedCount = useMemo(() => items.filter((i) => i.status === 'blocked').length, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.clientSystemCode.toLowerCase().includes(q) ||
        item.primarySystemCode.toLowerCase().includes(q) ||
        item.businessName.toLowerCase().includes(q) ||
        item.terminalName.toLowerCase().includes(q)
      );
    });
  }, [items, search, statusFilter]);

  const handleCopyKey = async (key: string) => {
    try {
      await navigator.clipboard.writeText(key);
      message.success('16-digit Additional System Key copied to clipboard');
    } catch {
      message.error('Could not copy key');
    }
  };

  const columns: ColumnsType<AdminAdditionalSystemItem> = [
    {
      title: 'Business',
      dataIndex: 'businessName',
      key: 'businessName',
      render: (name: string, record) => (
        <div>
          <a
            onClick={() => onOpenBusiness(record.businessId)}
            style={{ fontWeight: 600, color: '#0f172a', fontSize: 13 }}
          >
            {name}
          </a>
          <div style={{ fontSize: 11, color: '#64748b' }}>
            Primary: <code>{record.primarySystemCode || '—'}</code>
          </div>
        </div>
      ),
    },
    {
      title: 'Additional System Code',
      dataIndex: 'clientSystemCode',
      key: 'clientSystemCode',
      render: (code: string, record) => (
        <div>
          <code style={{ fontSize: 13, fontWeight: 700, color: '#0369a1' }}>{code}</code>
          <div style={{ fontSize: 11, color: '#64748b' }}>{record.terminalName || '—'}</div>
        </div>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 155,
      render: (status: AdminAdditionalSystemItem['status']) => {
        const color =
          status === 'active'
            ? 'green'
            : status === 'blocked'
              ? 'red'
              : status === 'pending_activation'
                ? 'blue'
                : 'gold';
        const label =
          status === 'active'
            ? 'Active'
            : status === 'blocked'
              ? 'Blocked'
              : status === 'pending_activation'
                ? 'Awaiting Key Entry'
                : 'Pending Approval';
        return <Tag color={color}>{label}</Tag>;
      },
    },
    {
      title: '16-Digit Key',
      dataIndex: 'activationKey',
      key: 'activationKey',
      render: (key?: string) =>
        key ? (
          <Space size={6}>
            <code style={{ fontSize: 12, fontWeight: 700, color: '#334155' }}>{key}</code>
            <Button
              size="small"
              type="text"
              icon={<Copy size={12} />}
              onClick={() => void handleCopyKey(key)}
            />
          </Space>
        ) : (
          <span style={{ fontSize: 12, color: '#94a3b8' }}>Approve to generate key</span>
        ),
    },
    {
      title: 'Requested On',
      dataIndex: 'requestedAt',
      key: 'requestedAt',
      width: 150,
      render: (val: string | null) => (
        <span style={{ fontSize: 12, color: '#64748b' }}>{formatDate(val)}</span>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      align: 'right',
      render: (_: unknown, record) => (
        <Space size={4}>
          {record.status === 'pending' && (
            <Button
              type="primary"
              size="small"
              icon={<CheckCircle2 size={13} />}
              disabled={busy}
              onClick={async () => {
                const res = await onUpdateAdditionalSystem(
                  record.businessId,
                  record.clientSystemCode,
                  { action: 'approve' }
                );
                if (res.activationKey) {
                  setIssuedKeyBanner({
                    businessName: record.businessName,
                    code: record.clientSystemCode,
                    key: res.activationKey,
                  });
                }
              }}
            >
              Approve
            </Button>
          )}
          {record.status !== 'pending' && (
            <Button
              type="text"
              size="small"
              icon={<RefreshCw size={13} />}
              disabled={busy}
              onClick={async () => {
                const res = await onUpdateAdditionalSystem(
                  record.businessId,
                  record.clientSystemCode,
                  { action: 'regenerate-key' }
                );
                if (res.activationKey) {
                  setIssuedKeyBanner({
                    businessName: record.businessName,
                    code: record.clientSystemCode,
                    key: res.activationKey,
                  });
                }
              }}
            >
              New Key
            </Button>
          )}
          {record.status === 'blocked' ? (
            <Button
              type="text"
              size="small"
              icon={<Play size={13} />}
              disabled={busy}
              onClick={() =>
                void onUpdateAdditionalSystem(record.businessId, record.clientSystemCode, {
                  action: 'unblock',
                })
              }
            >
              Unblock
            </Button>
          ) : (
            <Button
              type="text"
              size="small"
              danger
              icon={<Ban size={13} />}
              disabled={busy}
              onClick={() =>
                void onUpdateAdditionalSystem(record.businessId, record.clientSystemCode, {
                  action: 'block',
                })
              }
            >
              Block
            </Button>
          )}
          <Popconfirm
            title="Remove this additional LAN system?"
            description="This counter/tablet will lose access to the store Primary Server."
            onConfirm={() =>
              void onRemoveAdditionalSystem(record.businessId, record.clientSystemCode)
            }
            okText="Remove"
            okButtonProps={{ danger: true }}
            cancelText="Cancel"
          >
            <Button type="text" size="small" danger icon={<Trash2 size={13} />} disabled={busy} />
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Additional Systems (LAN / Mobile)"
        subtitle="Approve additional counter PCs, phones, and tablets requesting connection to a store's Primary Server."
        eyebrow="Multi-Terminal Licensing"
        icon={Monitor}
        breadcrumbItems={[{ title: 'Dashboard' }, { title: 'Additional Systems' }]}
      />

      <Row gutter={[16, 16]} style={{ marginBottom: 20 }}>
        <Col xs={24} sm={12} lg={6}>
          <StatCard
            title="Pending Approval"
            value={pendingCount}
            loading={loading}
            subtitle={pendingCount > 0 ? 'Waiting for key issuance' : 'No pending requests'}
            icon={Clock}
            iconColor={pendingCount > 0 ? '#d97706' : '#64748b'}
            iconBg={pendingCount > 0 ? '#fffbeb' : '#f8fafc'}
          />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard
            title="Awaiting Key Entry"
            value={awaitingCount}
            loading={loading}
            subtitle="Approved, key not entered yet"
            icon={KeyRound}
            iconColor="#0284c7"
            iconBg="#f0f9ff"
          />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard
            title="Active LAN Systems"
            value={activeCount}
            loading={loading}
            subtitle="Authorized additional counters"
            icon={CheckCircle2}
            iconColor="#059669"
            iconBg="#ecfdf5"
          />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard
            title="Blocked"
            value={blockedCount}
            loading={loading}
            subtitle="Revoked LAN terminals"
            icon={Ban}
            iconColor="#dc2626"
            iconBg="#fef2f2"
          />
        </Col>
      </Row>

      {issuedKeyBanner && (
        <Card
          style={{
            marginBottom: 16,
            borderRadius: 12,
            border: '1px solid #86efac',
            background: '#f0fdf4',
          }}
          bodyStyle={{ padding: '14px 18px' }}
        >
          <Space wrap align="center">
            <Text strong style={{ color: '#166534' }}>
              Key issued for {issuedKeyBanner.businessName} ({issuedKeyBanner.code}):
            </Text>
            <code
              style={{
                fontSize: 16,
                fontWeight: 700,
                color: '#15803d',
                background: '#ffffff',
                padding: '4px 12px',
                borderRadius: 6,
                border: '1px solid #86efac',
                letterSpacing: '0.06em',
              }}
            >
              {issuedKeyBanner.key}
            </code>
            <Button
              size="small"
              type="primary"
              icon={<Copy size={13} />}
              onClick={() => void handleCopyKey(issuedKeyBanner.key)}
            >
              Copy 16-Digit Key
            </Button>
          </Space>
        </Card>
      )}

      <Card style={{ borderRadius: 12, border: '1px solid #e2e8f0' }} bodyStyle={{ padding: 0 }}>
        <div
          style={{
            padding: '14px 16px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 10,
            alignItems: 'center',
          }}
        >
          <Input
            prefix={<Search size={14} color="#94a3b8" />}
            placeholder="Search business, system code, or counter name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ maxWidth: 340 }}
          />
          <Select
            value={statusFilter}
            onChange={setStatusFilter}
            style={{ width: 190 }}
            options={[
              { value: 'all', label: 'All Statuses' },
              { value: 'pending', label: 'Pending Approval' },
              { value: 'pending_activation', label: 'Awaiting Key Entry' },
              { value: 'active', label: 'Active' },
              { value: 'blocked', label: 'Blocked' },
            ]}
          />
        </div>

        <Table<AdminAdditionalSystemItem>
          dataSource={filtered}
          columns={columns}
          loading={loading}
          rowKey={(r) => `${r.businessId}:${r.clientSystemCode}`}
          pagination={{ pageSize: 20, showSizeChanger: false }}
          size="middle"
          locale={{ emptyText: 'No additional system requests yet' }}
        />
      </Card>
    </div>
  );
};
