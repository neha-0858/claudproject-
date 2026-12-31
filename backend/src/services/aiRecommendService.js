import cloudConfig from '../config/cloudConfig.js';

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

/**
 * Deterministic rule-based VM recommendation fallback.
 * Parses workload intent, user count, OS cues, and resource intensity.
 * Always clamps output to central cloudConfig limits.
 */
function ruleBasedRecommend(prompt) {
  const text = String(prompt || '').toLowerCase();

  // Extract approximate student / user count if mentioned
  const countMatch = text.match(/(\d+)\s*(students?|users?|concurrent|people|devs?|developers?|learners?)/i);
  const users = countMatch ? Number(countMatch[1]) : 10;

  let osImage = 'Ubuntu 24.04';
  const notes = [];

  if (/(windows|\.net|active directory|sql server|asp\.net|powershell|iis)/i.test(text)) {
    osImage = 'Windows Server 2022';
    notes.push('Selected Windows Server 2022 for Windows/.NET enterprise workloads.');
  } else if (/(debian|minimal|lightweight|microservice|nginx|redis|postgres)/i.test(text)) {
    osImage = 'Debian 12';
    notes.push('Selected Debian 12 for its low memory footprint and stability.');
  } else if (/(ros|cuda|tensorflow|pytorch|legacy|22\.04|machine learning|deep learning|ai\b|ml\b)/i.test(text)) {
    osImage = 'Ubuntu 22.04';
    notes.push('Selected Ubuntu 22.04 LTS for mature ML/scientific library compatibility.');
  } else {
    osImage = 'Ubuntu 24.04';
    notes.push('Selected Ubuntu 24.04 LTS as a modern, versatile Linux lab environment.');
  }

  let vcpu = 2;
  let ramGb = 4;

  if (/(ml|deep learning|llm|training|pytorch|tensorflow|data science|spark|hadoop|kubernetes|k8s|cluster)/i.test(text)) {
    vcpu = users >= 30 ? 8 : 6;
    ramGb = users >= 30 ? 16 : 12;
    notes.push('Elevated CPU and RAM for compute- and memory-intensive data/ML libraries.');
  } else if (/(database|postgres|mysql|mongodb|oracle|sql|analytics)/i.test(text)) {
    vcpu = users >= 30 ? 6 : 4;
    ramGb = users >= 30 ? 16 : 8;
    notes.push('Sized extra RAM for database buffer pools and caching.');
  } else if (/(python|jupyter|lab|coding|programming|compiler|java|c\+\+|node|web)/i.test(text)) {
    if (users >= 60) {
      vcpu = 8;
      ramGb = 16;
    } else if (users >= 30) {
      vcpu = 4;
      ramGb = 8;
    } else if (users >= 15) {
      vcpu = 2;
      ramGb = 4;
    } else {
      vcpu = 2;
      ramGb = 4;
    }
    notes.push(`Sized for roughly ${users} concurrent lab users running dev tools and interpreters.`);
  } else if (/(test|sandbox|small|tiny|static|micro|demo|hello)/i.test(text)) {
    vcpu = 1;
    ramGb = 2;
    notes.push('Minimal footprint suitable for lightweight demos or single-user testing.');
  } else {
    vcpu = users >= 30 ? 4 : 2;
    ramGb = users >= 30 ? 8 : 4;
    notes.push('Balanced general-purpose sizing based on workload description.');
  }

  if (osImage === 'Windows Server 2022') {
    vcpu = Math.max(vcpu, 2);
    ramGb = Math.max(ramGb, 4);
    notes.push('Applied Windows Server 2022 baseline overhead.');
  }

  vcpu = clamp(vcpu, cloudConfig.vmLimits.minVcpu, cloudConfig.vmLimits.maxVcpu);
  ramGb = clamp(ramGb, cloudConfig.vmLimits.minRamGb, cloudConfig.vmLimits.maxRamGb);

  const estHourlyInr = Number(
    (vcpu * cloudConfig.billing.cpuPerVcpuHour + ramGb * cloudConfig.billing.ramPerGbHour).toFixed(2)
  );

  return {
    osImage,
    vcpu,
    ramGb,
    estimatedHourlyCostInr: estHourlyInr,
    explanation: notes.join(' '),
    source: 'rule-based',
  };
}

/**
 * Recommends VM specifications using Hugging Face Inference API if HF_API_KEY
 * is configured, falling back gracefully to the rule-based engine.
 * AI recommendations NEVER bypass host capacity validation on VM creation.
 */
export async function recommendVmSpec(prompt) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) {
    const err = new Error('Please describe your workload to receive a VM recommendation.');
    err.statusCode = 400;
    throw err;
  }

  const hfKey = process.env.HF_API_KEY;
  if (!hfKey) {
    return ruleBasedRecommend(cleanPrompt);
  }

  const model = process.env.HF_MODEL || 'mistralai/Mistral-7B-Instruct-v0.2';
  const validOs = cloudConfig.osImages.map((i) => i.id).join(', ');
  const instruction = `You are a cloud sizing assistant for a university mini-IaaS platform.
Given the workload request below, reply ONLY with a valid JSON object containing:
- "osImage": one of [${validOs}]
- "vcpu": integer between ${cloudConfig.vmLimits.minVcpu} and ${cloudConfig.vmLimits.maxVcpu}
- "ramGb": integer between ${cloudConfig.vmLimits.minRamGb} and ${cloudConfig.vmLimits.maxRamGb}
- "explanation": concise 1-2 sentence explanation

Request: "${cleanPrompt}"
JSON:`;

  try {
    const res = await fetch(`https://api-inference.huggingface.co/models/${model}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${hfKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: instruction,
        parameters: { max_new_tokens: 180, temperature: 0.2, return_full_text: false },
      }),
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return ruleBasedRecommend(cleanPrompt);
    }

    const data = await res.json();
    const rawText = Array.isArray(data) ? data[0]?.generated_text : data?.generated_text;
    const jsonMatch = String(rawText || '').match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return ruleBasedRecommend(cleanPrompt);
    }

    const parsed = JSON.parse(jsonMatch[0]);
    const allowedOs = cloudConfig.osImages.map((i) => i.id);
    const osImage = allowedOs.includes(parsed.osImage) ? parsed.osImage : 'Ubuntu 24.04';
    const vcpu = clamp(Math.round(Number(parsed.vcpu) || 2), cloudConfig.vmLimits.minVcpu, cloudConfig.vmLimits.maxVcpu);
    const ramGb = clamp(Math.round(Number(parsed.ramGb) || 4), cloudConfig.vmLimits.minRamGb, cloudConfig.vmLimits.maxRamGb);

    return {
      osImage,
      vcpu,
      ramGb,
      estimatedHourlyCostInr: Number(
        (vcpu * cloudConfig.billing.cpuPerVcpuHour + ramGb * cloudConfig.billing.ramPerGbHour).toFixed(2)
      ),
      explanation: String(parsed.explanation || 'AI-recommended configuration based on workload requirements.'),
      source: 'huggingface',
    };
  } catch {
    return ruleBasedRecommend(cleanPrompt);
  }
}
