import {randomBytes,scryptSync} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
// Secrets stay in a gitignored local file; never print them into terminal logs.
const salt=randomBytes(16).toString('hex');
const password=randomBytes(24).toString('base64url');
const hash=`scrypt$${salt}$${scryptSync(password,salt,64).toString('hex')}`;
const path=fileURLToPath(new URL('../.env.admin-setup.local',import.meta.url));
const body=`# PRIVATE: do not commit or send in chat. Copy values only into the homepage Vercel project.\n# Login password (keep in your password manager; NOT a Vercel variable): ${password}\nHOMEPAGE_ADMIN_USER=guil-admin\nHOMEPAGE_ADMIN_PASSWORD_HASH=${hash}\nHOMEPAGE_ADMIN_SECRET=${randomBytes(32).toString('hex')}\nCONTACT_FORM_SECRET=${randomBytes(32).toString('hex')}\nHOMEPAGE_SUPABASE_URL=\nHOMEPAGE_SUPABASE_SERVICE_ROLE_KEY=\n`;
try{await writeFile(path,body,{flag:'wx',mode:0o600});console.log('Private admin configuration created: homepage/.env.admin-setup.local. Open locally; do not share its contents.');}
catch(error){if(error.code==='EEXIST'){console.error('Configuration already exists. It was not overwritten.');process.exitCode=1;}else throw error;}
