import { describe, expect, it } from 'vitest';
import { moveFaqItem, updateFaqItem, updateFaqCategory } from './faqUtils';

describe('FAQ item helpers', () => {
  it('moves an item without mutating the source array', () => {
    const source = ['First', 'Second', 'Third'];
    expect(moveFaqItem(source, 0, 2)).toEqual(['Second', 'Third', 'First']);
    expect(source).toEqual(['First', 'Second', 'Third']);
  });

  it('returns the original array for invalid moves', () => {
    const source = ['First'];
    expect(moveFaqItem(source, -1, 0)).toBe(source);
    expect(moveFaqItem(source, 0, 4)).toBe(source);
    expect(moveFaqItem(source, 0, 0)).toBe(source);
    expect(moveFaqItem(source, Number.NaN, 0)).toBe(source);
  });
});


describe('FAQ sidebar updates', () => {
  const data = {allow_multiple:false, heading:'Help', categories:[{name:'Delivery',visible:true}, {name:'Returns'}], items:[
    {question:'When?', answer:'<p><strong>Tomorrow</strong></p>', initially_open:true, category:'Delivery', custom:'preserved'},
    {question:'Refunds?', answer:'<p>Yes</p>', initially_open:false, category:'Returns'},
  ]};
  it('updates one field while preserving saved content and unknown fields', () => {
    const next = updateFaqItem(data,0,{question:'Delivery time?'});
    expect(next.items[0]).toEqual({...data.items[0],question:'Delivery time?'});
    expect(next.items[1]).toBe(data.items[1]);
    expect(next.heading).toBe('Help');
    expect(data.items[0].question).toBe('When?');
  });
  it('keeps only one selected answer open unless multiple answers are enabled', () => {
    expect(updateFaqItem(data,1,{initially_open:true}).items.map((item: any) => item.initially_open)).toEqual([false,true]);
    expect(updateFaqItem({...data,allow_multiple:true},1,{initially_open:true}).items.map((item: any) => item.initially_open)).toEqual([true,true]);
  });
  it('preserves category assignments when renaming and clears only a removed category', () => {
    const renamed = updateFaqCategory(data,0,{name:'Shipping'});
    expect(renamed.items[0]).toEqual({...data.items[0],category:'Shipping'});
    expect(renamed.items[1]).toBe(data.items[1]);
    expect(updateFaqCategory(data,0,null).items[0].category).toBe('');
    expect(updateFaqCategory(data,0,null).categories).toEqual([data.categories[1]]);
    expect(data.categories[0].name).toBe('Delivery');
  });
});
