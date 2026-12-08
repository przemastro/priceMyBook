import {withAppAccess} from '../../../server/app-access.js';
import {env} from 'cloudflare:workers';
import {handleLibrary} from '../../../server/library-handler.js';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>withAppAccess(request,env,handleLibrary);
export const PUT=(request:Request)=>withAppAccess(request,env,handleLibrary);
export const POST=(request:Request)=>withAppAccess(request,env,handleLibrary);
