import { cypherList, cypherMap, cypherString, parseAgtype } from './cypher-utils.js';

describe('cypher-utils', () => {
  it('escapes single quotes and backslashes in strings', () => {
    expect(cypherString("O'Brien")).toBe("'O\\'Brien'");
    expect(cypherString('a\\b')).toBe("'a\\\\b'");
  });

  it('builds a Cypher list literal of quoted strings', () => {
    expect(cypherList(['a', 'b'])).toBe("['a', 'b']");
  });

  it('builds a Cypher map literal skipping undefined values', () => {
    expect(cypherMap({ a: 1, b: 'x', c: undefined, d: true })).toBe("{a: 1, b: 'x', d: true}");
  });

  it('parses agtype text by stripping the trailing type suffix', () => {
    expect(parseAgtype<string>('"eip155:1:0xabc"::agtype')).toBe('eip155:1:0xabc');
    expect(parseAgtype<{ a: number }>('{"a": 1}::vertex')).toEqual({ a: 1 });
  });
});
