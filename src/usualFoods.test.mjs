import test from 'node:test'
import assert from 'node:assert/strict'
import { foodInCategory, foodPhoto, foodPhotoIndex, isArlaProteinPudding } from './usualFoods.js'

test('legacy restaurant foods appear alongside meals without changing their saved category', () => {
  const glow = { id: 'glow-philly-steak', category: 'Meals' }
  assert.equal(foodInCategory(glow, 'Meals'), true)
  assert.equal(foodInCategory({ id: 'p8', category: 'Meals' }, 'Meals'), true)
  assert.equal(foodInCategory({ id: 'custom', category: 'Restaurants' }, 'Meals'), true)
  assert.equal(foodInCategory({ id: 'custom', category: 'Restaurants' }, 'Other'), false)
})

test('uncategorized and unrecognized saved foods remain browsable under Other', () => {
  assert.equal(foodInCategory({ name: 'Uncategorized' }, 'Other'), true)
  assert.equal(foodInCategory({ category: 'Legacy' }, 'Other'), true)
  assert.equal(foodInCategory({ category: 'Breakfast' }, 'Other'), false)
})

test('known saved foods resolve matching photos, including official Arla pudding imagery', () => {
  assert.equal(foodPhotoIndex('Boiled Egg'), 1)
  assert.equal(foodPhoto({ id: 'p8' }), '/food/tawook-breast-platter.jpg')
  assert.equal(isArlaProteinPudding({ name: 'Arla Protein Pudding' }), true)
  assert.match(foodPhoto({ name: 'Arla Protein Pudding' }), /^https:\/\/images\.arla\.com\//)
  assert.match(foodPhoto({ name: 'Arla Protein Chocolate Pudding' }), /CBF622D7/)
  assert.equal(foodPhoto({ name: 'Custom meal' }), null)
})
