import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Tenant from '../models/Tenant.js';
import VirtualMachine from '../models/VirtualMachine.js';
import VMEvent from '../models/VMEvent.js';
import HostMetric from '../models/HostMetric.js';
import AutoScalingGroup from '../models/AutoScalingGroup.js';
import { ensureHostsInitialized } from '../services/hostService.js';
import { getSystemSettings } from '../services/settingsService.js';
import { createVm } from '../services/vmService.js';
import { captureHostMetricsSnapshot } from '../services/metricService.js';
import { generateTenantId, generateAsgId } from './ids.js';

/**
 * Ensures core infrastructure records exist on every startup (safe & idempotent).
 */
export async function bootstrapCoreData() {
  await ensureHostsInitialized();
  await getSystemSettings();

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@nimbuslab.edu').toLowerCase().trim();
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@Nimbus2026';
  const adminName = process.env.ADMIN_NAME || 'NimbusLab Administrator';

  const existingAdmin = await User.findOne({ email: adminEmail });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(adminPassword, 10);
    await User.create({
      name: adminName,
      email: adminEmail,
      passwordHash,
      role: 'admin',
      tenantId: null,
    });
    console.log(`[Seed] Created admin account: ${adminEmail}`);
  }
}

/**
 * Seeds optional realistic academic tenants, VMs, historical events, and heatmap
 * snapshots for hackathon demonstrations. Idempotent — skips if tenants exist.
 */
export async function seedDemoData() {
  await bootstrapCoreData();

  const existingTenants = await Tenant.countDocuments();
  if (existingTenants > 0) {
    console.log('[Seed] Tenants already exist; skipping demo seed.');
    return;
  }

  const demoSpecs = [
    {
      name: 'CSE Python & AI Lab',
      slug: 'cse-python-ai-lab',
      department: 'Computer Science & Engineering',
      email: 'cse-lab@nimbuslab.edu',
      userName: 'Dr. Ananya Sharma',
      password: 'Tenant@2026',
    },
    {
      name: 'Data Science Research Group',
      slug: 'ds-research-group',
      department: 'Data Science & Analytics',
      email: 'ds-lab@nimbuslab.edu',
      userName: 'Prof. Vikram Patel',
      password: 'Tenant@2026',
    },
    {
      name: 'Cloud & DevOps Society',
      slug: 'cloud-devops-society',
      department: 'Information Technology',
      email: 'devops@nimbuslab.edu',
      userName: 'Neha Verma',
      password: 'Tenant@2026',
    },
  ];

  const createdTenants = [];
  for (const spec of demoSpecs) {
    const tenantId = generateTenantId();
    const tenant = await Tenant.create({
      tenantId,
      name: spec.name,
      slug: spec.slug,
      department: spec.department,
      contactEmail: spec.email,
      status: 'active',
    });
    const passwordHash = await bcrypt.hash(spec.password, 10);
    const user = await User.create({
      name: spec.userName,
      email: spec.email,
      passwordHash,
      role: 'tenant',
      tenantId,
    });
    createdTenants.push({ tenant, user });
  }

  // Provision realistic VMs across the 4 hosts
  const vmPlans = [
    { tIdx: 0, name: 'python-lab-hub', osImage: 'Ubuntu 24.04', vcpu: 6, ramGb: 10 },
    { tIdx: 0, name: 'jupyter-notebook-01', osImage: 'Ubuntu 22.04', vcpu: 4, ramGb: 8 },
    { tIdx: 1, name: 'pg-analytics-db', osImage: 'Debian 12', vcpu: 4, ramGb: 12 },
    { tIdx: 1, name: 'spark-worker-alpha', osImage: 'Ubuntu 22.04', vcpu: 8, ramGb: 12 },
    { tIdx: 2, name: 'ci-runner-node', osImage: 'Debian 12', vcpu: 4, ramGb: 6 },
    { tIdx: 2, name: 'dotnet-portal-win', osImage: 'Windows Server 2022', vcpu: 4, ramGb: 8 },
  ];

  const createdVms = [];
  const now = Date.now();
  for (let i = 0; i < vmPlans.length; i += 1) {
    const p = vmPlans[i];
    const owner = createdTenants[p.tIdx];
    const vm = await createVm(
      {
        name: p.name,
        tenantId: owner.tenant.tenantId,
        osImage: p.osImage,
        vcpu: p.vcpu,
        ramGb: p.ramGb,
        startImmediately: true,
      },
      owner.user
    );

    // Backdate start events so billing and monthly charts look immediately informative
    const hoursAgo = 12 + i * 6;
    const backdated = new Date(now - hoursAgo * 60 * 60 * 1000);
    await VirtualMachine.updateOne(
      { vmId: vm.vmId },
      { $set: { createdAt: backdated, lastStartedAt: backdated } }
    );
    await VMEvent.updateMany(
      { vmId: vm.vmId },
      { $set: { timestamp: backdated } }
    );
    createdVms.push(vm);
  }

  // Create a sample Auto Scaling Group
  await AutoScalingGroup.create({
    asgId: generateAsgId(),
    name: 'CSE Lab Burst Pool',
    tenantId: createdTenants[0].tenant.tenantId,
    enabled: true,
    cpuThresholdPct: 75,
    minVms: 1,
    maxVms: 4,
    cooldownSeconds: 180,
    template: {
      namePrefix: 'lab-burst',
      vcpu: 2,
      ramGb: 4,
      osImage: 'Ubuntu 24.04',
    },
  });

  // Backfill 8 heatmap snapshots over the last 4 hours if empty
  const metricCount = await HostMetric.countDocuments();
  if (metricCount === 0) {
    for (let step = 8; step >= 1; step -= 1) {
      const ts = new Date(now - step * 30 * 60 * 1000);
      await captureHostMetricsSnapshot(ts);
    }
    await captureHostMetricsSnapshot(new Date());
  }

  console.log(`[Seed] Seeded ${createdTenants.length} demo tenants and ${createdVms.length} VMs.`);
}
