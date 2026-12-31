import { describe, expect, it } from 'vitest';
import { suggestName } from './spelling';

describe('suggestName', () => {
  it.each([
    ['Kalculaor', 'Calculator'], ['Black kalculaor', 'Black calculator'], ['umbrela', 'umbrella'], ['Brown walet', 'Brown wallet'],
    ['Airpodes', 'Airpods'], ['hedfones', 'headphones'], ['Laptob', 'Laptop'], ['Samsung fone', 'Samsung phone'], ['chargar', 'charger'], ['botlle', 'bottle'],
  ])('corrects %s', (typed, better) => expect(suggestName(typed)).toBe(better));

  it.each([
    'Calculator', 'Two calculators', 'AirPods', 'Black boAt earbuds', 'HP laptop charger', 'Table tennis racket', 'Casio fx-991', 'Titan watch', 'Parker pen',
    'College ID card', 'Water bottle', 'Hostel room keys', 'Chemistry book', 'Lab coat', 'Geometry box', 'Wireless mouse', 'Maths notes', 'Chhatri', 'Bike key', 'Denim jacket',
    'Power bank', 'Ray-Ban sunglasses', 'White apron', 'Football', 'Cricket bat', 'Drawing sheets', 'PAN card', 'Novel', 'Sling bag', 'Redmi phone', 'Watch strap', 'Phone case', '',
  ])('leaves "%s" alone', (typed) => expect(suggestName(typed)).toBeNull());
});
