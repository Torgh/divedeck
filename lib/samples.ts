/**
 * The fictional sample dives (examples/*.uddf) are known in a log by their file's hash. Git writes the
 * files with either line ending, by machine, so both count: samples loaded on the phone or another
 * computer are recognised too.
 */
export const SAMPLE_HASHES: ReadonlySet<string> = new Set([
  "27aab6f7d90caf41424dfa028038e966dad23fd4728dddf4f157c3b246b29f8c",
  "4a95471d3978fb6acf3c8a9b298c3514c463b485c28a080453809221df49fded",
  "cd39ca7793233b3f9f37a337b1b13b8c105090be7ac0731310368f1de12f5c08",
  "3c6c0b65e73bc5cb07988bb8eebf0b82d4b57390999c3d333887f02b18a0bea0",
]);

export const isSample = (dive: { source: { sha256: string } }): boolean => SAMPLE_HASHES.has(dive.source.sha256);
