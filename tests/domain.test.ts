import test from 'node:test';import assert from 'node:assert/strict';
import {initial,daily,review,priorDay,upsert,stats,demoAttempt,seeds} from '../src/domain.ts';
test('exactly one card per bucket, stable daily deck',()=>{const s=initial();const d=daily(s,'2026-12-18');assert.equal(d.cards.length,3);assert.deepEqual(d.cards.map(c=>s.phrases.find(p=>p.id===c.phraseId)?.bucket),['work','leisure','family']);assert.equal(daily(s,d.date),d)});
test('all unchecked review is valid, no penalty',()=>{const s=initial();daily(s,'2026-12-18');review(s,'2026-12-19',[false,false,false]);assert.equal(stats(s).applied,0);assert.equal(daily(s,'2026-12-19').review?.applied.length,3)});
test('review counted once after edits',()=>{const s=initial();daily(s,'2026-12-18');review(s,'2026-12-19',[true,true,false]);review(s,'2026-12-19',[true,false,false]);assert.equal(stats(s).applied,1)});
test('missed day does not invent review',()=>{const s=initial();daily(s,'2026-12-18');assert.equal(priorDay(s,'2026-12-20'),undefined)});
test('discovery merges duplicates',()=>{const s=initial();upsert(s,{...seeds[0],lastSeen:'2026-12-18'});assert.equal(s.phrases.length,6);assert.equal(s.phrases[0].count,1)});
test('demo practice never fabricates accuracy',()=>{const s=initial();const d=daily(s,'2026-12-18');d.cards[0].attempt=demoAttempt(seeds[0].es,seeds[0],'speak');assert.equal(stats(s).completed,1);assert.equal(stats(s).accuracy,null)});
test('verified accuracy plus application delays review, fresh deck fills category',()=>{const s=initial();const d=daily(s,'2026-12-18');d.cards[0].attempt={complete:true,kind:'assessed',accuracy:95,pronunciation:null,feedback:'Good'};review(s,'2026-12-19',[true,false,false]);assert.notEqual(daily(s,'2026-12-19').cards[0].phraseId,d.cards[0].phraseId)});
