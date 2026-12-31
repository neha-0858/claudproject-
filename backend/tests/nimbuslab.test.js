import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { MongoMemoryServer } from 'mongodb-memory-server';

import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import cloudConfig from '../src/config/cloudConfig.js';
import User from '../src/models/User.js';
import Tenant from '../src/models/Tenant.js';
import Host from '../src/models/Host.js';
import VirtualMachine from '../src/models/VirtualMachine.js';
import VMEvent from '../src/models/VMEvent.js';
import BillingRecord from '../src/models/BillingRecord.js';
import AutoScalingGroup from '../src/models/AutoScalingGroup.js';
import HostMetric from '../src/models/HostMetric.js';
import SystemSetting from '../src/models/SystemSetting.js';
import { ensureHostsInitialized } from '../src/services/hostService.js';
import { getSystemSettings } from '../src/services/settingsService.js';

let mongod;
let app;
let adminToken;
let tenantAToken;
let tenantBToken;
let tenantAId;
let tenantBId;

async function resetClusterState() {
  await Promise.all([
    VirtualMachine.deleteMany({}),
    VMEvent.deleteMany({}),
    BillingRecord.deleteMany({}),
    AutoScalingGroup.deleteMany({}),
    HostMetric.deleteMany({}),
    Host.deleteMany({}),
    SystemSetting.deleteMany({}),
    User.deleteMany({}),
    Tenant.deleteMany({}),
  ]);

  await ensureHostsInitialized();
  await getSystemSettings();

  // Create Admin
  const adminHash = await bcrypt.hash('AdminPass123!', 6);
  await User.create({
    name: 'Test Admin',
    email: 'admin@test.edu',
    passwordHash: adminHash,
    role: 'admin',
    tenantId: null,
  });

  const adminLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@test.edu', password: 'AdminPass123!' });
  assert.equal(adminLogin.status, 200);
  adminToken = adminLogin.body.token;

  // Register Tenant A
  const regA = await request(app).post('/api/auth/register').send({
    name: 'Alice Lab',
    email: 'alice@test.edu',
    password: 'Password123!',
    tenantName: 'Tenant Alpha',
    department: 'CSE',
  });
  assert.equal(regA.status, 201);
  tenantAToken = regA.body.token;
  tenantAId = regA.body.tenant.tenantId;

  // Register Tenant B
  const regB = await request(app).post('/api/auth/register').send({
    name: 'Bob Lab',
    email: 'bob@test.edu',
    password: 'Password123!',
    tenantName: 'Tenant Beta',
    department: 'IT',
  });
  assert.equal(regB.status, 201);
  tenantBToken = regB.body.token;
  tenantBId = regB.body.tenant.tenantId;
}

describe('NimbusLab Mini IaaS Comprehensive Test Suite', () => {
  before(async () => {
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = 'test-secret-key-for-nimbuslab-suite-2026';
    process.env.ROLL_NO = '2200320100999';
    process.env.GIT_COMMIT = 'testsha123';

    if (process.env.TEST_MONGODB_URI) {
      await connectDatabase(process.env.TEST_MONGODB_URI);
    } else {
      mongod = await MongoMemoryServer.create();
      await connectDatabase(mongod.getUri());
    }
    app = createApp();
  });

  after(async () => {
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  beforeEach(async () => {
    await resetClusterState();
  });

  it('GET /health returns roll_no, problem, commit, and healthy status', async () => {
    const res = await request(app).get('/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.roll_no, '2200320100999');
    assert.equal(res.body.problem, 1);
    assert.equal(res.body.commit, 'testsha123');
    assert.equal(res.body.status, 'healthy');
    assert.equal(res.body.database, 'connected');
  });

  it('Central cloudConfig enforces exact hackathon system parameters', async () => {
    const hostsRes = await request(app)
      .get('/api/hosts')
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(hostsRes.status, 200);
    assert.equal(hostsRes.body.hosts.length, 4);
    for (const host of hostsRes.body.hosts) {
      assert.equal(host.physicalCores, 16);
      assert.equal(host.cpuOvercommitRatio, 1.5);
      assert.equal(host.vcpuCapacity, 24);
      assert.equal(host.totalRamGb, 32);
      assert.equal(host.allowRamOvercommit, false);
    }
    assert.equal(cloudConfig.placement.defaultPolicy, 'Best-Fit');
    assert.equal(cloudConfig.billing.cpuPerVcpuHour, 3);
    assert.equal(cloudConfig.billing.ramPerGbHour, 0.5);
  });

  it('1. Creates a VM successfully and reserves CPU/RAM on assigned host', async () => {
    const res = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        name: 'ubuntu-lab-1',
        osImage: 'Ubuntu 24.04',
        vcpu: 4,
        ramGb: 8,
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.vm.status, 'Running');
    assert.equal(res.body.vm.tenantId, tenantAId);
    assert.equal(res.body.vm.vcpu, 4);
    assert.equal(res.body.vm.ramGb, 8);

    const host = await Host.findOne({ hostId: res.body.vm.hostId });
    assert.equal(host.usedVcpu, 4);
    assert.equal(host.usedRamGb, 8);
    assert.equal(host.runningVmCount, 1);
  });

  it('2. Rejects VM creation when CPU capacity is insufficient (respecting 1.5x overcommit = 24 vCPU)', async () => {
    // Fill all 4 hosts with 20 vCPU / 4 GB RAM each -> 4 vCPU free per host, plenty of RAM free
    for (let i = 1; i <= 4; i += 1) {
      await Host.updateOne(
        { hostId: `host-${i}` },
        { $set: { usedVcpu: 20, usedRamGb: 4, runningVmCount: 1 } }
      );
    }

    // Request 8 vCPU, 4 GB RAM -> RAM fits everywhere, CPU fits nowhere
    const res = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        name: 'cpu-heavy-vm',
        osImage: 'Debian 12',
        vcpu: 8,
        ramGb: 4,
      });

    assert.equal(res.status, 409);
    assert.match(res.body.error, /8 free vCPU/i);

    const rejectEvt = await VMEvent.findOne({ eventType: 'VM_REQUEST_REJECTED' });
    assert.ok(rejectEvt, 'Expected VM_REQUEST_REJECTED event logged in MongoDB');
  });

  it('3. Rejects VM creation when RAM capacity is insufficient (no RAM overcommit)', async () => {
    // Leave only 8 GB free RAM on every host, plenty of free vCPU
    for (let i = 1; i <= 4; i += 1) {
      await Host.updateOne(
        { hostId: `host-${i}` },
        { $set: { usedVcpu: 4, usedRamGb: 24, runningVmCount: 1 } }
      );
    }

    const res = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({
        name: 'ram-heavy-vm',
        osImage: 'Ubuntu 22.04',
        vcpu: 2,
        ramGb: 12,
      });

    assert.equal(res.status, 409);
    assert.equal(res.body.error, 'No host has 12 GB free RAM.');
  });

  it('4. Best-Fit placement chooses the host with least remaining suitable capacity', async () => {
    // Set distinct free capacities:
    // host-1: 20 GB free RAM, 20 vCPU free
    // host-2: 10 GB free RAM, 10 vCPU free  <-- tightest fit for 4 vCPU / 8 GB RAM
    // host-3: 24 GB free RAM, 16 vCPU free
    // host-4: 32 GB free RAM, 24 vCPU free
    await Host.updateOne({ hostId: 'host-1' }, { $set: { usedVcpu: 4, usedRamGb: 12 } });
    await Host.updateOne({ hostId: 'host-2' }, { $set: { usedVcpu: 14, usedRamGb: 22 } });
    await Host.updateOne({ hostId: 'host-3' }, { $set: { usedVcpu: 8, usedRamGb: 8 } });
    await Host.updateOne({ hostId: 'host-4' }, { $set: { usedVcpu: 0, usedRamGb: 0 } });

    const res = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'best-fit-vm', osImage: 'Ubuntu 24.04', vcpu: 4, ramGb: 8 });

    assert.equal(res.status, 201);
    assert.equal(res.body.vm.hostId, 'host-2');
    assert.equal(res.body.vm.placementPolicyUsed, 'Best-Fit');
  });

  it('5. First-Fit placement chooses the first host (host-1 -> host-4) that satisfies requirements', async () => {
    // Switch policy to First-Fit as admin
    const switchRes = await request(app)
      .patch('/api/settings/policy')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ placementPolicy: 'First-Fit' });
    assert.equal(switchRes.status, 200);
    assert.equal(switchRes.body.placementPolicy, 'First-Fit');

    // Verify policy change event persisted
    const policyEvt = await VMEvent.findOne({ eventType: 'PLACEMENT_POLICY_CHANGED' });
    assert.ok(policyEvt);

    // host-1 has enough capacity (20 free RAM), host-2 is tighter (10 free RAM)
    await Host.updateOne({ hostId: 'host-1' }, { $set: { usedVcpu: 4, usedRamGb: 12 } });
    await Host.updateOne({ hostId: 'host-2' }, { $set: { usedVcpu: 14, usedRamGb: 22 } });

    const res = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'first-fit-vm', osImage: 'Debian 12', vcpu: 4, ramGb: 8 });

    assert.equal(res.status, 201);
    assert.equal(res.body.vm.hostId, 'host-1');
    assert.equal(res.body.vm.placementPolicyUsed, 'First-Fit');
  });

  it('6 & 7. Stop releases resources but keeps hostId; Restart re-allocates or reassigns if full', async () => {
    const created = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'lifecycle-vm', osImage: 'Ubuntu 24.04', vcpu: 4, ramGb: 12 });
    const vmId = created.body.vm.vmId;
    const originalHost = created.body.vm.hostId;

    // Stop VM
    const stopRes = await request(app)
      .patch(`/api/vms/${vmId}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ action: 'stop' });
    assert.equal(stopRes.status, 200);
    assert.equal(stopRes.body.vm.status, 'Stopped');
    assert.equal(stopRes.body.vm.hostId, originalHost);

    const hostAfterStop = await Host.findOne({ hostId: originalHost });
    assert.equal(hostAfterStop.usedVcpu, 0);
    assert.equal(hostAfterStop.usedRamGb, 0);

    // Fill original host so restart must reassign to another suitable host
    await Host.updateOne({ hostId: originalHost }, { $set: { usedVcpu: 20, usedRamGb: 28 } });

    const startRes = await request(app)
      .patch(`/api/vms/${vmId}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ action: 'start' });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.body.vm.status, 'Running');
    assert.equal(startRes.body.reassigned, true);
    assert.notEqual(startRes.body.vm.hostId, originalHost);

    const reassignedEvt = await VMEvent.findOne({ vmId, eventType: 'HOST_REASSIGNED' });
    assert.ok(reassignedEvt);
  });

  it('8. Terminating a VM releases resources and blocks restarting', async () => {
    const created = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'term-vm', osImage: 'Windows Server 2022', vcpu: 4, ramGb: 8 });
    const vmId = created.body.vm.vmId;

    const termRes = await request(app)
      .delete(`/api/vms/${vmId}`)
      .set('Authorization', `Bearer ${tenantAToken}`);
    assert.equal(termRes.status, 200);
    assert.equal(termRes.body.vm.status, 'Terminated');

    const restartRes = await request(app)
      .patch(`/api/vms/${vmId}`)
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ action: 'start' });
    assert.equal(restartRes.status, 409);
    assert.match(restartRes.body.error, /Terminated/i);
  });

  it('9. Admin live migration moves Running VM, updates both hosts, and rejects insufficient target', async () => {
    const created = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'mig-vm', osImage: 'Ubuntu 22.04', vcpu: 4, ramGb: 8 });
    const vmId = created.body.vm.vmId;
    const srcHost = created.body.vm.hostId;
    const targetHost = srcHost === 'host-1' ? 'host-2' : 'host-1';

    // Successful migration
    const migOk = await request(app)
      .post(`/api/vms/${vmId}/migrate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetHostId: targetHost });
    assert.equal(migOk.status, 200);
    assert.equal(migOk.body.vm.hostId, targetHost);
    assert.equal(migOk.body.vm.status, 'Running');

    const srcDoc = await Host.findOne({ hostId: srcHost });
    const tgtDoc = await Host.findOne({ hostId: targetHost });
    assert.equal(srcDoc.usedVcpu, 0);
    assert.equal(srcDoc.usedRamGb, 0);
    assert.equal(tgtDoc.usedVcpu, 4);
    assert.equal(tgtDoc.usedRamGb, 8);

    // Fill original host RAM and verify migration back is rejected
    await Host.updateOne({ hostId: srcHost }, { $set: { usedRamGb: 30 } });
    const migFail = await request(app)
      .post(`/api/vms/${vmId}/migrate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetHostId: srcHost });
    assert.equal(migFail.status, 409);
    assert.match(migFail.body.error, /8 GB free RAM/i);
  });

  it('10 & 14. Enforces strict tenant isolation and blocks unauthorized admin operations', async () => {
    const vmARes = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'alpha-secret', osImage: 'Ubuntu 24.04', vcpu: 2, ramGb: 4 });
    const vmAId = vmARes.body.vm.vmId;

    // Tenant B cannot see Tenant A VM in list
    const listB = await request(app)
      .get('/api/vms')
      .set('Authorization', `Bearer ${tenantBToken}`);
    assert.equal(listB.status, 200);
    assert.equal(listB.body.vms.length, 0);

    // Tenant B cannot fetch, modify, or delete Tenant A VM
    assert.equal(
      (await request(app).get(`/api/vms/${vmAId}`).set('Authorization', `Bearer ${tenantBToken}`)).status,
      403
    );
    assert.equal(
      (await request(app).patch(`/api/vms/${vmAId}`).set('Authorization', `Bearer ${tenantBToken}`).send({ action: 'stop' })).status,
      403
    );
    assert.equal(
      (await request(app).delete(`/api/vms/${vmAId}`).set('Authorization', `Bearer ${tenantBToken}`)).status,
      403
    );

    // Tenant B cannot view Tenant A bill
    const billCross = await request(app)
      .get(`/api/tenants/${tenantAId}/bill`)
      .set('Authorization', `Bearer ${tenantBToken}`);
    assert.equal(billCross.status, 403);

    // Tenant cannot call admin-only endpoints
    assert.equal(
      (await request(app).patch('/api/settings/policy').set('Authorization', `Bearer ${tenantAToken}`).send({ placementPolicy: 'First-Fit' })).status,
      403
    );
    assert.equal(
      (await request(app).post(`/api/vms/${vmAId}/migrate`).set('Authorization', `Bearer ${tenantAToken}`).send({ targetHostId: 'host-2' })).status,
      403
    );
    assert.equal(
      (await request(app).post('/api/hosts/consolidate').set('Authorization', `Bearer ${tenantAToken}`)).status,
      403
    );
    assert.equal(
      (await request(app).get('/api/tenants').set('Authorization', `Bearer ${tenantAToken}`)).status,
      403
    );
  });

  it('11 & 12. Calculates CPU & RAM billing strictly from Running event timestamps (excludes Stopped time)', async () => {
    // Create a VM with 4 vCPU, 8 GB RAM
    const res = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'billing-test-vm', osImage: 'Ubuntu 24.04', vcpu: 4, ramGb: 8 });
    const vmId = res.body.vm.vmId;

    // Simulate lifecycle strictly via event timestamps:
    //   Created 10 hours ago
    //   Started #1: 10h ago -> Stopped #1: 8h ago  (2 hours running)
    //   [Stopped gap: 8h ago -> 5h ago = 3 hours NOT billed!]
    //   Started #2: 5h ago -> Terminated: 2h ago   (3 hours running)
    //   Total Running Hours = 5.0 hours
    //   CPU Cost = 4 * 5 * ₹3 = ₹60.00
    //   RAM Cost = 8 * 5 * ₹0.50 = ₹20.00
    //   Total Bill = ₹80.00
    const now = Date.now();
    const h = 60 * 60 * 1000;
    await VMEvent.deleteMany({ vmId });
    await VMEvent.insertMany([
      {
        eventId: 'evt-bill-1',
        actorType: 'tenant',
        eventType: 'VM_CREATED',
        vmId,
        tenantId: tenantAId,
        hostId: 'host-1',
        description: 'Created',
        timestamp: new Date(now - 10 * h),
      },
      {
        eventId: 'evt-bill-2',
        actorType: 'tenant',
        eventType: 'VM_STARTED',
        vmId,
        tenantId: tenantAId,
        hostId: 'host-1',
        description: 'Start 1',
        timestamp: new Date(now - 10 * h),
      },
      {
        eventId: 'evt-bill-3',
        actorType: 'tenant',
        eventType: 'VM_STOPPED',
        vmId,
        tenantId: tenantAId,
        hostId: 'host-1',
        description: 'Stop 1',
        timestamp: new Date(now - 8 * h),
      },
      {
        eventId: 'evt-bill-4',
        actorType: 'tenant',
        eventType: 'VM_STARTED',
        vmId,
        tenantId: tenantAId,
        hostId: 'host-1',
        description: 'Start 2',
        timestamp: new Date(now - 5 * h),
      },
      {
        eventId: 'evt-bill-5',
        actorType: 'tenant',
        eventType: 'VM_TERMINATED',
        vmId,
        tenantId: tenantAId,
        hostId: 'host-1',
        description: 'Terminated',
        timestamp: new Date(now - 2 * h),
      },
    ]);

    const billRes = await request(app)
      .get(`/api/tenants/${tenantAId}/bill`)
      .set('Authorization', `Bearer ${tenantAToken}`);

    assert.equal(billRes.status, 200);
    assert.equal(billRes.body.totalRunningHours, 5);
    assert.equal(billRes.body.cpuCost, 60);
    assert.equal(billRes.body.ramCost, 20);
    assert.equal(billRes.body.totalCost, 80);
  });

  it('13. Concurrent VM requests never over-allocate host RAM', async () => {
    // Only 16 GB RAM left on host-1; other hosts full
    await Host.updateOne({ hostId: 'host-1' }, { $set: { usedVcpu: 0, usedRamGb: 16 } });
    await Host.updateOne({ hostId: 'host-2' }, { $set: { usedVcpu: 0, usedRamGb: 32 } });
    await Host.updateOne({ hostId: 'host-3' }, { $set: { usedVcpu: 0, usedRamGb: 32 } });
    await Host.updateOne({ hostId: 'host-4' }, { $set: { usedVcpu: 0, usedRamGb: 32 } });

    // Fire 3 simultaneous requests each needing 10 GB RAM — ONLY 1 may succeed!
    const responses = await Promise.all([
      request(app).post('/api/vms').set('Authorization', `Bearer ${tenantAToken}`).send({ name: 'race-1', osImage: 'Debian 12', vcpu: 2, ramGb: 10 }),
      request(app).post('/api/vms').set('Authorization', `Bearer ${tenantAToken}`).send({ name: 'race-2', osImage: 'Debian 12', vcpu: 2, ramGb: 10 }),
      request(app).post('/api/vms').set('Authorization', `Bearer ${tenantAToken}`).send({ name: 'race-3', osImage: 'Debian 12', vcpu: 2, ramGb: 10 }),
    ]);

    const okCount = responses.filter((r) => r.status === 201).length;
    const rejectedCount = responses.filter((r) => r.status === 409).length;
    assert.equal(okCount, 1);
    assert.equal(rejectedCount, 2);

    const host1 = await Host.findOne({ hostId: 'host-1' });
    assert.equal(host1.usedRamGb, 26); // 16 + 10, never > 32
  });

  it('Bonus: Consolidation packs VMs, powers off empty hosts, and reports simulated energy estimate', async () => {
    // Switch to First-Fit, place 2 small VMs manually onto separate hosts
    await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'cons-vm-1', osImage: 'Debian 12', vcpu: 2, ramGb: 4 });
    const vm2Res = await request(app)
      .post('/api/vms')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ name: 'cons-vm-2', osImage: 'Debian 12', vcpu: 2, ramGb: 4 });

    // Move vm2 to host-3 to simulate fragmented placement
    await request(app)
      .post(`/api/vms/${vm2Res.body.vm.vmId}/migrate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ targetHostId: 'host-3' });

    const consRes = await request(app)
      .post('/api/hosts/consolidate')
      .set('Authorization', `Bearer ${adminToken}`);

    assert.equal(consRes.status, 200);
    assert.ok(consRes.body.poweredOffHosts.length >= 2);
    assert.ok(consRes.body.energyEstimate.savedWatts > 0);
    assert.match(consRes.body.energyEstimate.disclaimer, /Simulated/i);
  });

  it('Bonus: AI VM recommendation returns valid spec using rule-based fallback', async () => {
    const res = await request(app)
      .post('/api/ai/recommend')
      .set('Authorization', `Bearer ${tenantAToken}`)
      .send({ prompt: 'A Linux machine for a Python lab of 40 students' });

    assert.equal(res.status, 200);
    assert.equal(res.body.recommendation.osImage, 'Ubuntu 24.04');
    assert.ok(res.body.recommendation.vcpu >= 4);
    assert.ok(res.body.recommendation.ramGb >= 8);
    assert.equal(res.body.recommendation.source, 'rule-based');
  });

  it('Bonus: Auto Scaling Group scales out when threshold exceeded and honors cooldown', async () => {
    // Push cluster CPU above threshold (e.g., 80 / 96 vCPU = 83.3%)
    await Host.updateOne({ hostId: 'host-1' }, { $set: { usedVcpu: 20, usedRamGb: 16, runningVmCount: 1 } });
    await Host.updateOne({ hostId: 'host-2' }, { $set: { usedVcpu: 20, usedRamGb: 16, runningVmCount: 1 } });
    await Host.updateOne({ hostId: 'host-3' }, { $set: { usedVcpu: 20, usedRamGb: 16, runningVmCount: 1 } });
    await Host.updateOne({ hostId: 'host-4' }, { $set: { usedVcpu: 20, usedRamGb: 16, runningVmCount: 1 } });

    const createAsg = await request(app)
      .post('/api/autoscaling')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Lab Scale Pool',
        tenantId: tenantAId,
        cpuThresholdPct: 70,
        minVms: 0,
        maxVms: 3,
        cooldownSeconds: 300,
        template: { namePrefix: 'burst', vcpu: 2, ramGb: 4, osImage: 'Ubuntu 24.04' },
      });
    assert.equal(createAsg.status, 201);
    const asgId = createAsg.body.group.asgId;

    const eval1 = await request(app)
      .post(`/api/autoscaling/${asgId}/evaluate`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(eval1.status, 200);
    assert.equal(eval1.body.scaled, true);

    // Immediate second evaluation must be blocked by cooldown
    const eval2 = await request(app)
      .post(`/api/autoscaling/${asgId}/evaluate`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(eval2.status, 200);
    assert.equal(eval2.body.scaled, false);
    assert.match(eval2.body.reason, /Cooldown/i);
  });
});
