import { readFileSync } from 'node:fs'

import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { getBytes, ref, uploadString } from 'firebase/storage'
import { afterAll, beforeAll, describe, it } from 'vitest'

const projectId = 'demo-breweros'

let testEnv: RulesTestEnvironment

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    storage: {
      host: '127.0.0.1',
      port: 9199,
      rules: readFileSync('storage.rules', 'utf8'),
    },
  })
})

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup()
  }
})

describe('storage rules', () => {
  it('allows users to write and read only inside their own folder', async () => {
    const aliceStorage = testEnv.authenticatedContext('alice').storage()
    const ownRef = ref(aliceStorage, 'users/alice/recipes/file-1.txt')

    await assertSucceeds(uploadString(ownRef, 'private brew data'))
    await assertSucceeds(getBytes(ownRef))
  })

  it('blocks users from reading another user folder', async () => {
    const aliceStorage = testEnv.authenticatedContext('alice').storage()
    const bobStorage = testEnv.authenticatedContext('bob').storage()

    const aliceRef = ref(aliceStorage, 'users/alice/recipes/file-2.txt')
    await assertSucceeds(uploadString(aliceRef, 'private brew data'))

    const bobReadingAliceRef = ref(bobStorage, 'users/alice/recipes/file-2.txt')
    await assertFails(getBytes(bobReadingAliceRef))
  })
})
