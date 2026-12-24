import redis from '../config/redis.js';
export const fail=(status,message)=>Object.assign(new Error(message),{status});
export const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
export const protect=wrap(async(req,res,next)=>{
 const id=req.cookies.session;
 if(!id) throw fail(401,'Authentication required');
 const data=await redis.get(`session-${id}`);
 if(!data) throw fail(401,'Session expired');
 req.user=JSON.parse(data); next();
});
export function errorHandler(err,req,res,next){
 if(res.headersSent)return next(err);
 const status=err.status || (err.code===11000?409:['ValidationError','CastError'].includes(err.name)?400:500);
 if(status===500)console.error(err);
 res.status(status).json({message:status===500?'Internal server error':err.message});
}
