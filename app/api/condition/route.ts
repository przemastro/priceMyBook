import {withAppAccess} from '../../../server/app-access.js';
import {env} from 'cloudflare:workers';
import {handleCondition} from '../../../server/condition-handler.js';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>withAppAccess(request,env,handleCondition);
export const POST=(request:Request)=>withAppAccess(request,env,handleCondition);
