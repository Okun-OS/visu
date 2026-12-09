/**
 * Architekturregeln (ADR-0003): Die Domäne und die Geometrie sind frei von UI-, DOM-,
 * Three.js- und Persistenz-Abhängigkeiten.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

const FORBIDDEN = [/from ['"]react/, /from ['"]three/, /from ['"]@react-three/, /from ['"]dexie/, /from ['"]next/, /from ['"]@\/(components|state|storage|app|rendering)/];

describe('Architektur', () => {
  it.each([['domain'], ['rendering/geometry'], ['rendering/human'], ['rendering/template']])('%s importiert keine UI/3D/Persistenz-Bibliotheken', (dir) => {
    for (const f of files(dir)) {
      const src = readFileSync(f, 'utf8');
      for (const rule of FORBIDDEN) {
        if ((dir === 'rendering/geometry' || dir === 'rendering/template') && rule.source.includes('rendering')) continue;
        expect(rule.test(src), `${f} verletzt ${rule}`).toBe(false);
      }
    }
  });

  it('Online-Client: reine Module ohne UI-, 3D- und Persistenz-Abhängigkeiten (React nur in hooks.ts)', () => {
    for (const f of files('online')) {
      if (f.endsWith('hooks.ts')) continue;
      const src = readFileSync(f, 'utf8');
      for (const rule of FORBIDDEN) expect(rule.test(src), `${f} verletzt ${rule}`).toBe(false);
    }
  });

  it('Kein console.log in Anwendungscode (keine Messwerte in Logs)', () => {
    for (const dir of ['domain', 'rendering', 'storage', 'state', 'components', 'app', 'online']) {
      for (const f of files(dir)) {
        expect(/console\.log\(/.test(readFileSync(f, 'utf8')), f).toBe(false);
      }
    }
  });
});
