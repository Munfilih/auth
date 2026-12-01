import React, { useMemo, useState } from 'react';
import {
  Button,
  Card,
  Col,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
  message,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckCircle2,
  Clock3,
  FileCheck2,
  QrCode,
  ShieldAlert,
} from 'lucide-react';
import type {
  RegisteredBusiness,
  UpdateRegisteredBusinessZatcaInput,
  ZatcaEnvironment,
  ZatcaOtpStatus,
  ZatcaPhase,
  ZatcaStatus,
} from '../types';
import { EmptyState } from '../components/EmptyState';
import { PageHeader } from '../components/PageHeader';
import { StatCard } from '../components/StatCard';

const { Text } = Typography;

const ZATCA_SECTIONS = ['all', 'phase2', 'phase1', 'pending', 'not_configured', 'suspended'] as const;
type ZatcaSection = (typeof ZATCA_SECTIONS)[number];

interface ZatcaEinvoicePageProps {
  businesses: RegisteredBusiness[];
  loading: boolean;
  busy: boolean;
  onSave: (businessId: string, input: UpdateRegisteredBusinessZatcaInput) => Promise<void>;
}

function getPhase(business: RegisteredBusiness): ZatcaPhase {
  return business.zatcaPhase || 'none';
}

function getStatus(business: RegisteredBusiness): ZatcaStatus {
  return business.zatcaStatus || 'not_configured';
}

function getEnvironment(business: RegisteredBusiness): ZatcaEnvironment {
  return business.zatcaEnvironment || 'sandbox';
}

function getOtpStatus(business: RegisteredBusiness): ZatcaOtpStatus {
  return business.zatcaOtpStatus || 'not_requested';
}

function phaseLabel(phase: ZatcaPhase): string {
  if (phase === 'phase2') return 'Phase 2 · Integration';
  if (phase === 'phase1') return 'Phase 1 · Generation';
  return 'None';
}

function statusLabel(status: ZatcaStatus): string {
  if (status === 'active') return 'Active';
  if (status === 'pending') return 'Pending';
  if (status === 'suspended') return 'Suspended';
  return 'Not Configured';
}

function environmentLabel(env: ZatcaEnvironment): string {
  if (env === 'production') return 'Production';
  if (env === 'simulation') return 'Simulation';
  return 'Sandbox';
}

function otpStatusLabel(status: ZatcaOtpStatus): string {
  if (status === 'onboarded') return 'Onboarded';
  if (status === 'pending') return 'Pending OTP';
  return 'Not Requested';
}

function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const [year, month, day] = value.split('-').map(Number);
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
    new Date(year, month - 1, day)
  );
}

export const ZatcaEinvoicePage: React.FC<ZatcaEinvoicePageProps> = ({
  businesses,
  loading,
  busy,
  onSave,
}) => {
  const [section, setSection] = useState<ZatcaSection>('all');
  const [search, setSearch] = useState('');
  const [editingBusiness, setEditingBusiness] = useState<RegisteredBusiness | null>(null);

  const [zatcaPhase, setZatcaPhase] = useState<ZatcaPhase>('none');
  const [zatcaStatus, setZatcaStatus] = useState<ZatcaStatus>('not_configured');
  const [zatcaEnvironment, setZatcaEnvironment] = useState<ZatcaEnvironment>('sandbox');
  const [zatcaVatNumber, setZatcaVatNumber] = useState('');
  const [zatcaCrNumber, setZatcaCrNumber] = useState('');
  const [zatcaOtpStatus, setZatcaOtpStatus] = useState<ZatcaOtpStatus>('not_requested');
  const [zatcaOnboardedAt, setZatcaOnboardedAt] = useState('');
  const [zatcaNotes, setZatcaNotes] = useState('');
  const [saveError, setSaveError] = useState('');

  const managedBusinesses = useMemo(
    () => businesses.filter((business) => !business.legacy),
    [businesses]
  );

  const counts = useMemo(() => {
    let phase2Active = 0;
    let phase1Active = 0;
    let phase2All = 0;
    let phase1All = 0;
    let pending = 0;
    let notConfigured = 0;
    let suspended = 0;

    managedBusinesses.forEach((business) => {
      const phase = getPhase(business);
      const status = getStatus(business);
      if (phase === 'phase2') {
        phase2All += 1;
        if (status === 'active') phase2Active += 1;
      }
      if (phase === 'phase1') {
        phase1All += 1;
        if (status === 'active') phase1Active += 1;
      }
      if (status === 'pending') pending += 1;
      if (status === 'not_configured') notConfigured += 1;
      if (status === 'suspended') suspended += 1;
    });

    return {
      phase2Active,
      phase1Active,
      phase2All,
      phase1All,
      pending,
      notConfigured,
      suspended,
    };
  }, [managedBusinesses]);

  const filteredBusinesses = useMemo(() => {
    const query = search.trim().toLowerCase();
    return managedBusinesses.filter((business) => {
      const phase = getPhase(business);
      const status = getStatus(business);
      if (section === 'phase2' && phase !== 'phase2') return false;
      if (section === 'phase1' && phase !== 'phase1') return false;
      if (section === 'pending' && status !== 'pending') return false;
      if (section === 'not_configured' && status !== 'not_configured') return false;
      if (section === 'suspended' && status !== 'suspended') return false;

      if (!query) return true;
      return [
        business.businessName,
        business.username,
        business.zatcaVatNumber || '',
        business.zatcaCrNumber || '',
        ...business.systemCodes.map((system) => system.systemCode),
      ].some((value) => value.toLowerCase().includes(query));
    });
  }, [managedBusinesses, search, section]);

  const openEditor = (business: RegisteredBusiness) => {
    setEditingBusiness(business);
    setZatcaPhase(getPhase(business));
    setZatcaStatus(getStatus(business));
    setZatcaEnvironment(getEnvironment(business));
    setZatcaVatNumber(business.zatcaVatNumber || '');
    setZatcaCrNumber(business.zatcaCrNumber || '');
    setZatcaOtpStatus(getOtpStatus(business));
    setZatcaOnboardedAt(business.zatcaOnboardedAt || '');
    setZatcaNotes(business.zatcaNotes || '');
    setSaveError('');
  };

  const handleSave = async () => {
    if (!editingBusiness) return;
    const trimmedVat = zatcaVatNumber.trim();
    if (trimmedVat && !/^\d{15}$/.test(trimmedVat)) {
      setSaveError('Saudi VAT number must be exactly 15 digits.');
      return;
    }
    try {
      await onSave(editingBusiness.id, {
        zatcaPhase,
        zatcaStatus,
        zatcaEnvironment,
        zatcaVatNumber: trimmedVat,
        zatcaCrNumber: zatcaCrNumber.trim(),
        zatcaOtpStatus,
        zatcaOnboardedAt: zatcaOnboardedAt || null,
        zatcaNotes: zatcaNotes.trim(),
      });
      setEditingBusiness(null);
      message.success('ZATCA E-Invoice settings saved.');
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Failed to save ZATCA E-Invoice settings.'
      );
    }
  };

  const columns: ColumnsType<RegisteredBusiness> = [
    {
      title: 'Business',
      dataIndex: 'businessName',
      key: 'businessName',
      sorter: (left, right) => left.businessName.localeCompare(right.businessName),
      render: (name: string, business) => (
        <div>
          <Text strong>{name}</Text>
          <div style={{ color: '#64748b', fontSize: 11 }}>{business.username}</div>
        </div>
      ),
    },
    {
      title: 'VAT / CR Number',
      key: 'taxIds',
      render: (_, business) => (
        <div>
          <div style={{ fontSize: 12 }}>
            {business.zatcaVatNumber ? (
              <code style={{ color: '#7c3aed', fontWeight: 600 }}>{business.zatcaVatNumber}</code>
            ) : (
              <Text type="secondary">No VAT</Text>
            )}
          </div>
          {business.zatcaCrNumber && (
            <div style={{ color: '#64748b', fontSize: 11 }}>CR: {business.zatcaCrNumber}</div>
          )}
        </div>
      ),
    },
    {
      title: 'ZATCA Phase',
      key: 'zatcaPhase',
      render: (_, business) => {
        const phase = getPhase(business);
        const color = phase === 'phase2' ? 'purple' : phase === 'phase1' ? 'blue' : 'default';
        return <Tag color={color}>{phaseLabel(phase)}</Tag>;
      },
    },
    {
      title: 'Environment',
      key: 'zatcaEnvironment',
      render: (_, business) => {
        const env = getEnvironment(business);
        const color = env === 'production' ? 'green' : env === 'simulation' ? 'orange' : 'default';
        return <Tag color={color}>{environmentLabel(env)}</Tag>;
      },
    },
    {
      title: 'Status',
      key: 'zatcaStatus',
      render: (_, business) => {
        const status = getStatus(business);
        const color =
          status === 'active'
            ? 'green'
            : status === 'pending'
              ? 'orange'
              : status === 'suspended'
                ? 'red'
                : 'default';
        return <Tag color={color}>{statusLabel(status)}</Tag>;
      },
    },
    {
      title: 'Fatoora CSID',
      key: 'zatcaOtpStatus',
      render: (_, business) => {
        const otp = getOtpStatus(business);
        const color = otp === 'onboarded' ? 'green' : otp === 'pending' ? 'orange' : 'default';
        return <Tag color={color}>{otpStatusLabel(otp)}</Tag>;
      },
    },
    {
      title: 'Onboarded',
      dataIndex: 'zatcaOnboardedAt',
      key: 'zatcaOnboardedAt',
      render: (value: string | null | undefined) => formatDate(value),
    },
    {
      title: '',
      key: 'actions',
      align: 'right',
      render: (_, business) => (
        <Button type="link" onClick={() => openEditor(business)}>
          Configure ZATCA
        </Button>
      ),
    },
  ];

  const sections = [
    { key: 'all', label: `All (${managedBusinesses.length})` },
    { key: 'phase2', label: `Phase 2 (${counts.phase2All})` },
    { key: 'phase1', label: `Phase 1 (${counts.phase1All})` },
    { key: 'pending', label: `Pending (${counts.pending})` },
    { key: 'not_configured', label: `Not Configured (${counts.notConfigured})` },
    { key: 'suspended', label: `Suspended (${counts.suspended})` },
  ];

  return (
    <div>
      <PageHeader
        title="ZATCA E-Invoice"
        subtitle="Manage ZATCA Phase 1 & Phase 2 e-invoicing compliance, VAT/CR details, and Fatoora onboarding for registered businesses."
        eyebrow="Compliance & E-Invoicing"
        icon={QrCode}
      />

      <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
        <Col xs={24} sm={12} lg={6}>
          <StatCard
            title="Phase 2 Active"
            value={counts.phase2Active}
            subtitle="Integration enabled"
            icon={CheckCircle2}
            iconColor="#059669"
            iconBg="#ecfdf5"
            onClick={() => setSection('phase2')}
          />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard
            title="Phase 1 Active"
            value={counts.phase1Active}
            subtitle="QR & generation"
            icon={FileCheck2}
            iconColor="#0284c7"
            iconBg="#f0f9ff"
            onClick={() => setSection('phase1')}
          />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard
            title="Pending Onboarding"
            value={counts.pending}
            subtitle="Awaiting Fatoora CSID"
            icon={Clock3}
            iconColor="#d97706"
            iconBg="#fffbeb"
            onClick={() => setSection('pending')}
          />
        </Col>
        <Col xs={24} sm={12} lg={6}>
          <StatCard
            title="Not Configured"
            value={counts.notConfigured}
            subtitle={counts.suspended > 0 ? `${counts.suspended} suspended` : 'No ZATCA setup'}
            icon={ShieldAlert}
            iconColor="#64748b"
            iconBg="#f1f5f9"
            onClick={() => setSection('not_configured')}
          />
        </Col>
      </Row>

      <Card bodyStyle={{ padding: 16 }} style={{ borderRadius: 12, border: '1px solid #e2e8f0' }}>
        <Space direction="vertical" size={16} style={{ display: 'flex' }}>
          <Tabs
            activeKey={section}
            items={sections}
            onChange={(key) => {
              const selected = ZATCA_SECTIONS.find((candidate) => candidate === key);
              if (selected) setSection(selected);
            }}
          />
          <Input.Search
            allowClear
            placeholder="Search business, VAT number, CR number, or system code"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            style={{ maxWidth: 460 }}
          />
          {managedBusinesses.length === 0 && !loading ? (
            <EmptyState
              title="No registered businesses"
              description="Register a business before configuring ZATCA E-Invoice compliance."
            />
          ) : (
            <Table
              rowKey="id"
              columns={columns}
              dataSource={filteredBusinesses}
              loading={loading}
              pagination={{ pageSize: 10, showSizeChanger: false }}
              locale={{ emptyText: 'No businesses match this ZATCA filter.' }}
              scroll={{ x: 1050 }}
            />
          )}
        </Space>
      </Card>

      <Modal
        title={`ZATCA E-Invoice · ${editingBusiness?.businessName || ''}`}
        open={Boolean(editingBusiness)}
        onCancel={() => setEditingBusiness(null)}
        onOk={() => void handleSave()}
        okText="Save ZATCA Settings"
        confirmLoading={busy}
        width={560}
        destroyOnClose
      >
        <Space direction="vertical" size={14} style={{ display: 'flex', marginTop: 16 }}>
          <Row gutter={12}>
            <Col span={12}>
              <Text strong style={{ display: 'block', marginBottom: 6 }}>ZATCA Phase</Text>
              <Select
                style={{ width: '100%' }}
                value={zatcaPhase}
                onChange={(value: ZatcaPhase) => setZatcaPhase(value)}
                options={[
                  { value: 'none', label: 'None' },
                  { value: 'phase1', label: 'Phase 1 · Generation' },
                  { value: 'phase2', label: 'Phase 2 · Integration' },
                ]}
              />
            </Col>
            <Col span={12}>
              <Text strong style={{ display: 'block', marginBottom: 6 }}>Compliance Status</Text>
              <Select
                style={{ width: '100%' }}
                value={zatcaStatus}
                onChange={(value: ZatcaStatus) => setZatcaStatus(value)}
                options={[
                  { value: 'not_configured', label: 'Not Configured' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'active', label: 'Active' },
                  { value: 'suspended', label: 'Suspended' },
                ]}
              />
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={12}>
              <Text strong style={{ display: 'block', marginBottom: 6 }}>Environment</Text>
              <Select
                style={{ width: '100%' }}
                value={zatcaEnvironment}
                onChange={(value: ZatcaEnvironment) => setZatcaEnvironment(value)}
                options={[
                  { value: 'sandbox', label: 'Sandbox' },
                  { value: 'simulation', label: 'Simulation' },
                  { value: 'production', label: 'Production' },
                ]}
              />
            </Col>
            <Col span={12}>
              <Text strong style={{ display: 'block', marginBottom: 6 }}>Fatoora CSID / OTP</Text>
              <Select
                style={{ width: '100%' }}
                value={zatcaOtpStatus}
                onChange={(value: ZatcaOtpStatus) => setZatcaOtpStatus(value)}
                options={[
                  { value: 'not_requested', label: 'Not Requested' },
                  { value: 'pending', label: 'Pending OTP' },
                  { value: 'onboarded', label: 'Onboarded' },
                ]}
              />
            </Col>
          </Row>

          <Row gutter={12}>
            <Col span={12}>
              <Text strong style={{ display: 'block', marginBottom: 6 }}>VAT Number (15 digits)</Text>
              <Input
                maxLength={15}
                value={zatcaVatNumber}
                onChange={(event) => setZatcaVatNumber(event.target.value.replace(/\D/g, ''))}
                placeholder="300000000000003"
              />
            </Col>
            <Col span={12}>
              <Text strong style={{ display: 'block', marginBottom: 6 }}>CR Number</Text>
              <Input
                maxLength={40}
                value={zatcaCrNumber}
                onChange={(event) => setZatcaCrNumber(event.target.value)}
                placeholder="Commercial Registration No."
              />
            </Col>
          </Row>

          <div>
            <Text strong style={{ display: 'block', marginBottom: 6 }}>Onboarded Date</Text>
            <Input
              type="date"
              value={zatcaOnboardedAt}
              onChange={(event) => setZatcaOnboardedAt(event.target.value)}
            />
          </div>

          <div>
            <Text strong style={{ display: 'block', marginBottom: 6 }}>Compliance Notes</Text>
            <Input.TextArea
              rows={3}
              maxLength={1000}
              showCount
              value={zatcaNotes}
              onChange={(event) => setZatcaNotes(event.target.value)}
              placeholder="Optional Fatoora onboarding, CSID, or taxpayer integration notes"
            />
          </div>

          {saveError && <Text type="danger">{saveError}</Text>}
        </Space>
      </Modal>
    </div>
  );
};
