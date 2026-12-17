// Copies the compiled contracts into chain/release, so Render can deploy them without Cairo.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
mkdirSync(new URL('release/', import.meta.url), { recursive: true });
for (const name of ['PrivictMarket', 'PrivictPitches', 'PrivictGroups']) for (const kind of ['contract_class', 'compiled_contract_class']) {
  const data = JSON.parse(readFileSync(new URL(`../contracts/target/dev/privict_${name}.${kind}.json`, import.meta.url), 'utf8'));
  delete data.sierra_program_debug_info;
  writeFileSync(new URL(`release/${name}.${kind}.json`, import.meta.url), JSON.stringify(data));
}
