// Counts Hifdh items that are due for review across every collection, the
// same way the Hifdh page's own chooser counts them. Lets other screens
// (Practice) show the number without opening Hifdh.
import { COLLECTIONS } from '../data/collections.js'
import { getHifdhProgress } from './hifdhProgress.js'
import { isDue } from './spacedRepetition.js'

export async function countHifdhDue(user) {
  const counts = await Promise.all(
    COLLECTIONS.map(async (c) => {
      const progress = (await getHifdhProgress(user, c.id)) || {}
      return c.items.filter(it => isDue(progress[it.key])).length
    }),
  )
  return counts.reduce((a, b) => a + b, 0)
}
