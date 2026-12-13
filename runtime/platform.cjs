'use strict';
const {createHash,randomUUID,randomBytes}=require('node:crypto');
const sha256=value=>createHash('sha256').update(value).digest('hex');
const nonce=()=>randomBytes(16).toString('hex');
module.exports={randomUUID,sha256,nonce};
