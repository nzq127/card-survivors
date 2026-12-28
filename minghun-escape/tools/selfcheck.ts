import { selfCheck } from '../src/scene/wallgen.ts';

const result = selfCheck();
for (const line of result.lines) {
  console.log(line);
}
console.log(result.ok ? '自检结论：全部通过' : '自检结论：存在失败项');
process.exit(result.ok ? 0 : 1);