/**
 * Prints the SQL to create an admin account: `npm run admin:hash -- <username>`.
 * There is no sign-up or bootstrap flow: the first admin is inserted directly in the database.
 * The password is read from the terminal (hidden) and only its argon2id hash is printed.
 */
import { createInterface } from 'node:readline';
import { hashPassword } from '../src/server/admin/password';

const username = process.argv[2];
if (!username || !/^[A-Za-z0-9._-]{2,64}$/.test(username)) {
  console.error('Usage: npm run admin:hash -- <username>   (letters, digits, . _ -)');
  process.exit(1);
}

function ask(question: string): Promise<string> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: process.stdin.isTTY,
  });
  if (process.stdin.isTTY) {
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (s.includes(question)) process.stdout.write(question);
    };
  }
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      if (process.stdin.isTTY) process.stdout.write('\n');
      resolve(answer);
    }),
  );
}

const password = await ask('Password (at least 12 characters): ');
if (password.length < 12) {
  console.error('The password must have at least 12 characters.');
  process.exit(1);
}
if ((await ask('Repeat the password: ')) !== password) {
  console.error('The passwords do not match.');
  process.exit(1);
}
const hash = await hashPassword(password);
console.log('\nRun this against the Pantry database:\n');
console.log(`INSERT INTO admin_user (username, password_hash) VALUES ('${username}', '${hash}');`);
