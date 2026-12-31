/**
 * CENTRAL SYSTEM CONFIGURATION — SINGLE SOURCE OF TRUTH
 * -----------------------------------------------------
 * Every physical host capacity, overcommit policy, placement algorithm default,
 * billing rate, OS image, and simulated energy parameter lives here.
 * Do NOT hardcode any of these constants elsewhere in the codebase.
 */

const PHYSICAL_HOSTS = 4;
const CPU_CORES_PER_HOST = 16;
const RAM_GB_PER_HOST = 32;
const CPU_OVERCOMMIT_RATIO = 1.5;
const VCPU_CAPACITY_PER_HOST = Math.floor(CPU_CORES_PER_HOST * CPU_OVERCOMMIT_RATIO); // 24 vCPU

const cloudConfig = Object.freeze({
  projectName: 'NimbusLab',
  problemNumber: 1,

  // Physical cluster topology & capacity
  cluster: Object.freeze({
    physicalHosts: PHYSICAL_HOSTS,
    hostIds: Object.freeze(
      Array.from({ length: PHYSICAL_HOSTS }, (_, i) => `host-${i + 1}`)
    ),
    cpuCoresPerHost: CPU_CORES_PER_HOST,
    ramGbPerHost: RAM_GB_PER_HOST,
    cpuOvercommitRatio: CPU_OVERCOMMIT_RATIO,
    vcpuCapacityPerHost: VCPU_CAPACITY_PER_HOST, // 16 * 1.5 = 24 vCPU
    allowRamOvercommit: false,
    totalPhysicalCores: PHYSICAL_HOSTS * CPU_CORES_PER_HOST, // 64 physical cores
    totalVcpuCapacity: PHYSICAL_HOSTS * VCPU_CAPACITY_PER_HOST, // 96 vCPU
    totalRamGb: PHYSICAL_HOSTS * RAM_GB_PER_HOST, // 128 GB
  }),

  // VM placement policies
  placement: Object.freeze({
    defaultPolicy: 'Best-Fit',
    availablePolicies: Object.freeze(['Best-Fit', 'First-Fit']),
  }),

  // Metering & billing rates (Indian Rupees)
  billing: Object.freeze({
    currency: 'INR',
    currencySymbol: '₹',
    cpuPerVcpuHour: 3, // ₹3 per vCPU-hour
    ramPerGbHour: 0.5, // ₹0.50 per GB-hour
  }),

  // Supported VM resource bounds for input validation
  vmLimits: Object.freeze({
    minVcpu: 1,
    maxVcpu: VCPU_CAPACITY_PER_HOST,
    minRamGb: 1,
    maxRamGb: RAM_GB_PER_HOST,
    maxNameLength: 64,
  }),

  // Approved operating system images
  osImages: Object.freeze([
    Object.freeze({
      id: 'Ubuntu 24.04',
      label: 'Ubuntu 24.04 LTS',
      family: 'Linux',
      recommendedMinRamGb: 2,
      recommendedMinVcpu: 1,
      description: 'Modern LTS Linux ideal for web apps, containers, and Python labs.',
    }),
    Object.freeze({
      id: 'Ubuntu 22.04',
      label: 'Ubuntu 22.04 LTS',
      family: 'Linux',
      recommendedMinRamGb: 2,
      recommendedMinVcpu: 1,
      description: 'Battle-tested LTS Linux for ML toolchains, ROS, and academic stacks.',
    }),
    Object.freeze({
      id: 'Debian 12',
      label: 'Debian 12 (Bookworm)',
      family: 'Linux',
      recommendedMinRamGb: 1,
      recommendedMinVcpu: 1,
      description: 'Lightweight, rock-solid Linux for databases, APIs, and microservices.',
    }),
    Object.freeze({
      id: 'Windows Server 2022',
      label: 'Windows Server 2022',
      family: 'Windows',
      recommendedMinRamGb: 4,
      recommendedMinVcpu: 2,
      description: 'Enterprise Windows Server for .NET, Active Directory, and SQL labs.',
    }),
  ]),

  // Valid VM lifecycle states
  vmStates: Object.freeze({
    RUNNING: 'Running',
    STOPPED: 'Stopped',
    TERMINATED: 'Terminated',
  }),

  // Simulated power model (for consolidation ESTIMATE ONLY — not measured wattage)
  simulatedEnergy: Object.freeze({
    idleWattsPerHost: 120,
    maxWattsPerHost: 350,
    disclaimer:
      'Simulated estimate based on a linear host power model (120W idle – 350W max). Not actual electricity measurements.',
  }),

  // Hackathon metadata (overridable via environment variables)
  meta: Object.freeze({
    rollNo: process.env.ROLL_NO || 'YOUR_ROLL_NUMBER',
    commit:
      process.env.GIT_COMMIT ||
      process.env.RENDER_GIT_COMMIT ||
      process.env.VERCEL_GIT_COMMIT_SHA ||
      'local-dev',
  }),
});

export function getPublicConfig() {
  return {
    projectName: cloudConfig.projectName,
    problemNumber: cloudConfig.problemNumber,
    cluster: cloudConfig.cluster,
    placement: cloudConfig.placement,
    billing: cloudConfig.billing,
    vmLimits: cloudConfig.vmLimits,
    osImages: cloudConfig.osImages,
    simulatedEnergy: cloudConfig.simulatedEnergy,
  };
}

export default cloudConfig;
