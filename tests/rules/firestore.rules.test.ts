import { readFileSync } from 'node:fs'

import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import { afterAll, afterEach, beforeAll, describe, it } from 'vitest'

const projectId = 'demo-breweros'

let testEnv: RulesTestEnvironment

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId,
    firestore: {
      host: '127.0.0.1',
      port: 8080,
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  })
})

afterEach(async () => {
  if (testEnv) {
    await testEnv.clearFirestore()
  }
})

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup()
  }
})

describe('firestore rules', () => {
  it('allows owner to create and read own document', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore()
    const recipeRef = doc(aliceDb, 'recipes', 'alice-recipe')

    await assertSucceeds(setDoc(recipeRef, { ownerId: 'alice', name: 'Pale Ale' }))
    await assertSucceeds(getDoc(recipeRef))
  })

  it('blocks cross-user reads', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'recipes', 'seed'), {
        ownerId: 'alice',
        name: 'Private Recipe',
      })
    })

    const bobDb = testEnv.authenticatedContext('bob').firestore()
    await assertFails(getDoc(doc(bobDb, 'recipes', 'seed')))
  })

  it('blocks ownerId mutation after document creation', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'recipes', 'immutable-owner'), {
        ownerId: 'alice',
        status: 'draft',
      })
    })

    const aliceDb = testEnv.authenticatedContext('alice').firestore()
    await assertSucceeds(updateDoc(doc(aliceDb, 'recipes', 'immutable-owner'), { status: 'active' }))
    await assertFails(updateDoc(doc(aliceDb, 'recipes', 'immutable-owner'), { ownerId: 'bob' }))
  })
})
