import {Router} from 'express';
import bcrypt from 'bcryptjs';
import {randomUUID} from 'node:crypto';
import {User} from '../models/index.js';
import redis from '../config/redis.js';
import {wrap,fail} from '../middleware/common.js';
const router=Router();
const cookie={httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'};
const publicUser=u=>({id:String(u._id),name:u.name,email:u.email});
router.post('/register',wrap(async(req,res)=>{
 const {name,email,password}=req.body;
 if(typeof name!=='string'||!name.trim()||typeof email!=='string'||!/^\S+@\S+\.\S+$/.test(email)||typeof password!=='string'||password.length<8||Buffer.byteLength(password)>72)throw fail(400,'Valid name, email and password (8–72 bytes) required');
 const u=await User.create({name,email,password:await bcrypt.hash(password,12)});
 res.status(201).json({user:publicUser(u)});
}));
router.post('/login',wrap(async(req,res)=>{
 const {email,password}=req.body;
 if(typeof email!=='string'||typeof password!=='string')throw fail(400,'Email and password required');
 const u=await User.findOne({email:email.trim().toLowerCase()}).select('+password');
 if(!u||!await bcrypt.compare(password,u.password))throw fail(401,'Invalid credentials');
 if(req.cookies.session)await redis.del(`session-${req.cookies.session}`);
 const id=randomUUID(),user=publicUser(u);
 await redis.set(`session-${id}`,JSON.stringify(user),'EX',604800);
 res.cookie('session',id,{...cookie,maxAge:604800000}).json({user});
}));
router.post('/logout',wrap(async(req,res)=>{
 if(req.cookies.session)await redis.del(`session-${req.cookies.session}`);
 res.clearCookie('session',cookie).json({message:'Logged out'});
}));
export default router;
