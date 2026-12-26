import { beforeEach, expect, it, vi } from 'vitest'
import { clearAll, matching } from './store'

/** Every request waits until the test answers it. */
let requests: ((orders: number) => void)[]

beforeEach(() => {
  clearAll()
  requests = []
  vi.stubGlobal('fetch', () => new Promise((resolve) => {
    requests.push((orders) => resolve(new Response(JSON.stringify({ summary: { orders } }))))
  }))
})

const orders = () => matching.read().data?.summary.orders

it('loads again when the data expires while a screen is still waiting for it', async () => {
  const leave = matching.subscribe(() => {})
  void matching.visit()
  matching.expire() // An upload finished after the user opened the screen.
  expect(requests).toHaveLength(2)
  requests[1]?.(2)
  await vi.waitFor(() => expect(orders()).toBe(2))
  requests[0]?.(1)
  await new Promise((resolve) => setTimeout(resolve, 5))
  expect(orders()).toBe(2)
  leave()
})

it('loads nothing when the data expires and no screen shows it', () => {
  matching.expire()
  expect(requests).toHaveLength(0)
})

it('sends one request when two parts of a screen need the same data', () => {
  void matching.visit()
  void matching.visit()
  expect(requests).toHaveLength(1)
})

it('throws an answer away that arrives after signing out', async () => {
  const visit = matching.visit()
  matching.clear()
  requests[0]?.(1)
  await visit
  expect(matching.read().data).toBeNull()
})
