import {withAppAccess} from '../../../server/app-access.js';
import {env} from 'cloudflare:workers';
import {handleAssistant} from '../../../server/assistant-handler.js';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>withAppAccess(request,env,handleAssistant);
export const POST=(request:Request)=>withAppAccess(request,env,handleAssistant);
