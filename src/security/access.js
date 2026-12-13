const crypto=require("node:crypto");
function hasValidAccess(req,token){if(typeof token!=="string"||token.length<32)return false;const header=req.headers.authorization||"";if(!header.startsWith("Bearer "))return false;const supplied=Buffer.from(header.slice(7),"utf8"),expected=Buffer.from(token,"utf8");return supplied.length===expected.length&&crypto.timingSafeEqual(supplied,expected);}
module.exports={hasValidAccess};
