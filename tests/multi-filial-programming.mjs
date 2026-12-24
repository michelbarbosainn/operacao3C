import assert from 'node:assert/strict';
import {routeActions} from '../lib/mf-programming.mjs';
assert.deepEqual(routeActions({status:'EMPLACAR',is_loaded:false},true),['PROGRAMAR','NAO_EMBARCOU','HISTORICO']);
assert.deepEqual(routeActions({status:'PROGRAMADO',is_loaded:false},true),['PROGRAMAR','CARREGAR','NAO_EMBARCOU','HISTORICO']);
assert.deepEqual(routeActions({status:'PROGRAMADO',is_loaded:true},true),['DESFAZER_CARREGAMENTO','HISTORICO']);
assert.deepEqual(routeActions({status:'NÃO EMBARCOU',is_loaded:false},true),['REABRIR','HISTORICO']);
assert.deepEqual(routeActions({status:'PROGRAMADO',is_loaded:false},false),['HISTORICO']);
console.log('PASS');
