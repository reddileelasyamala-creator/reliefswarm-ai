import dotenv from 'dotenv';
import path from 'path';
import readline from 'readline';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(rootDir, '.env') });

const TARGET_URL = (process.env.TARGET_URL || 'https://reliefswarm-ai-jet.vercel.app').replace(/\/$/, '');
const bootstrapToken = (process.env.ADMIN_BOOTSTRAP_TOKEN || '').trim();

if (!bootstrapToken) {
  console.error('Error: ADMIN_BOOTSTRAP_TOKEN is not set in local .env.');
  process.exit(1);
}

function promptLine(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

function promptPassword(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;

    if (!stdin.isTTY) {
      const rl = readline.createInterface({ input: stdin, output: process.stdout });
      rl.question('', (ans) => {
        rl.close();
        resolve(ans.trim());
      });
      return;
    }

    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let password = '';
    const onData = (ch) => {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        stdin.setRawMode(Boolean(wasRaw));
        stdin.pause();
        stdin.removeListener('data', onData);
        process.stdout.write('\n');
        resolve(password);
      } else if (ch === '\u0003') {
        process.stdout.write('\nCancelled.\n');
        process.exit(1);
      } else if (ch === '\u007f' || ch === '\b') {
        if (password.length > 0) {
          password = password.slice(0, -1);
          process.stdout.write('\b \b');
        }
      } else {
        password += ch;
        process.stdout.write('*');
      }
    };

    stdin.on('data', onData);
  });
}

async function main() {
  console.log(`\nReliefSwarm AI — Initial Production ADMIN Bootstrap (${TARGET_URL})\n`);
  const email = await promptLine('Admin Email: ');
  const displayName = (await promptLine('Display Name [Primary Command Admin]: ')) || 'Primary Command Admin';
  const password = await promptPassword('Admin Password (min 8 chars): ');

  if (!email || password.length < 8) {
    console.error('Error: Valid email and password (minimum 8 characters) are required.');
    process.exit(1);
  }

  const bootstrapRes = await fetch(`${TARGET_URL}/api/auth/bootstrap-admin`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, displayName, password, bootstrapToken }),
  });
  const bootstrapJson = await bootstrapRes.json().catch(() => ({}));

  if (!bootstrapRes.ok) {
    console.error(`Bootstrap failed (${bootstrapRes.status}): ${bootstrapJson?.error?.message || 'Unknown error'}`);
    process.exit(1);
  }

  const loginRes = await fetch(`${TARGET_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const loginJson = await loginRes.json().catch(() => ({}));

  if (!loginRes.ok || !loginJson?.data?.token) {
    console.error(`Login verification failed (${loginRes.status}).`);
    process.exit(1);
  }

  const overviewRes = await fetch(`${TARGET_URL}/api/overview`, {
    headers: { Authorization: `Bearer ${loginJson.data.token}` },
  });

  console.log(
    JSON.stringify(
      {
        adminCreated: true,
        email: loginJson.data.user.email,
        role: loginJson.data.user.role,
        loginVerified: true,
        protectedOverviewStatus: overviewRes.status,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('Bootstrap error:', err.message);
  process.exit(1);
});
