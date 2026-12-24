import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('Compatibilité Roblox (Luau)', () => {
  it("le moteur n'utilise rien qui se comporte différemment en Luau", () => {
    const sortie = execFileSync('npx', ['tsx', 'scripts/verifier-luau.ts'], { encoding: 'utf8', shell: process.platform === 'win32' });
    expect(sortie).toMatch(/compatible Luau/);
  }, 60_000);

  it('le moteur livré à Roblox a reçu ses retouches (sinon _G.pcall vaut nil et le jeu plante)', () => {
    const lua = readFileSync('roblox/src/shared/moteur.lua', 'utf8');
    expect(lua.startsWith('--!nocheck')).toBe(true);
    expect(lua).not.toMatch(/_G\.(pcall|rawget|getmetatable|coroutine|error|type|select)\b/);
  });
});
