import { describe, it, expect } from 'vitest'
import { LEVELS } from '../src/levels'
import { runBot } from '../src/bot'
import type { Cmd } from '../src/sim'

/** The solution of a mission with some steps left out, or replaced. */
const without = (id: number, ...steps: (number | [number, Cmd])[]): Cmd[] => LEVELS[id - 1].solution.flatMap((c, i) => { const s = steps.find(s => (typeof s === 'number' ? s : s[0]) === i); return s === undefined ? [c] : typeof s === 'number' ? [] : [s[1]] })

// Lazy or obvious attempts that must NOT work.
const lazy: [number, string, Cmd[]][] = [
  [2, 'turning around at once', [['turn', '1'], ['go', 15.2, 3.7], ['go', 21.5, 3.7]]],
  [3, 'plates held in the order you pass the doors', [['go', 6.5, 6.5], ['until', 20], ['go', 3.5, 4.5], ['until', 16], ['go', 6.5, 2.5], ['until', 12], ['turn', '1'], ['go', 12.2, 4], ['go', 15, 4], ['go', 18, 4], ['go', 22.5, 4]]],
  [3, 'only the first two doors', without(3, 0, 1)],
  [4, 'leaving without repaying', [['go', 9.3, 4], ['until', 4.2], ['go', 12.5, 2.5], ['until', 11], ['turn', '1'], ['go', 17.5, 1.5], ['until', 10.8], ['go', 19.5, 7.5]]],
  [4, 'nobody on plate B', [['go', 9.3, 4], ['until', 4.2], ['go', 14, 4], ['until', 11], ['turn', '1'], ['go', 17.5, 1.5], ['go', 20.5, 4.5], ['until', 3.8], ['go', 19.5, 7.5]]],
  [4, 'leaving plate B for the turnstile before the debt is due', [['go', 9.3, 4], ['until', 4.2], ['go', 12.5, 2.5], ['until', 6], ['turn', '1'], ['go', 17.5, 1.5], ['go', 20.5, 4.5], ['until', 3.8], ['go', 19.5, 7.5]]],
  [5, 'only the weight you brought', without(5, 8, 9, 10, 11)],
  [5, 'only the weight across the glass', without(5, [2, ['go', 13.5, 3.5]], 3, 6, 7)],
  [6, 'forgetting the plate', without(6, 0, 1)],
  [6, 'inverting before he has passed', without(6, [2, ['until', 6]])],
  [6, 'waiting until he has gone, and running', without(6, [2, ['until', 24]])],
  [6, 'waiting until he looks out of the alcove', without(6, [2, ['until', 14.5]])],
  [7, 'forgetting the weight', without(7, 4, 5, 6, 7)],
  [7, 'the same bridge twice', without(7, [8, ['go', 13.6, 2.5]], [9, ['go', 5.5, 2.5]])],
  [7, 'turning around too soon', without(7, [2, ['until', 7]])],
  [7, 'holding the plate first and going round the other way', [['go', 3.5, 5.5], ['until', 11.5], ['go', 14.5, 6.5], ['go', 22.5, 6.5], ['turn', '1'], ['go', 21.5, 3], ['until', 12], ['go', 14, 2.5], ['go', 5.5, 2.5], ['go', .5, 7.9]]],
  [8, 'forgetting plate A', without(8, 0, 1)],
  [8, 'forgetting plate B', without(8, 4)],
  [8, 'turning around as soon as you are through the wall', without(8, 4, 5)],
  [9, 'letting the belt carry you over the plate', [['go', 17.6, 5], ['until', 12.8], ['go', 7.5, 4.5], ['go', 3.5, 5.3], ['turn', '1'], ['go', 14.5, 2], ['hold', 15.5, 1.5, 12.6], ['go', 19, .5]]],
  [9, 'leaving through door A while it is still held, before plate B is due', [['go', 17.6, 5], ['until', 12.8], ['hold', 7.5, 4.5, 5.5], ['go', 3.5, 5.3], ['turn', '1'], ['go', 14.5, 2], ['go', 19, .5]]],
  [10, 'forgetting plate B', without(10, 0, 1)],
  [10, 'standing on one plate only', without(10, 6, 7)],
  [10, 'walking out with the case', without(10, 12)],
  [10, 'turning around straight away', [['go', 9.5, 5.5], ['until', 6], ['turn', '1'], ['go', 4.5, 5.5]]],
  [11, 'leaving before noon', [['go', 15.5, 8.5], ['until', 19], ['go', 16.9, 10], ['until', 13.9], ['go', 25.5, 10.5], ['act'], ['go', 24.5, 6.5], ['turn', '1'], ['go', 9.6, 9.8], ['until', 20], ['go', 5, 10], ['wait', .5], ['turn', '2'], ['go', 3.5, 4.5], ['until', 20], ['go', 12, .5]]],
  [11, 'not waiting on plate B', [['go', 16.9, 10], ['until', 13.9], ['go', 25.5, 10.5], ['act'], ['go', 24.5, 6.5], ['turn', '1'], ['go', 15.5, 8.5], ['until', 20], ['go', 9.6, 9.8], ['until', 36.1], ['go', 5, 10], ['wait', .5], ['turn', '2'], ['go', 3.5, 4.5], ['until', 30], ['go', 12, .5]]],
]
describe('shortcuts fail', () => {
  for (const [id, name, cmds] of lazy) it(`${id}: ${name}`, () => {
    let why = ''
    try { const s = runBot(LEVELS[id - 1], cmds); why = s.status === 'win' ? '' : s.blocked() || 'did not get out' } catch (e) { why = (e as Error).message }
    console.log(id, name, '=>', why)
    expect(why).not.toBe('')
  })
})
