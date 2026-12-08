import {withAppAccess} from '../../../../server/app-access.js';
import {env} from 'cloudflare:workers';
import {handleAmazon} from '../../../../server/amazon-handler.js';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>withAppAccess(request,env,handleAmazon);
export const POST=(request:Request)=>withAppAccess(request,env,handleAmazon);
