import {env} from 'cloudflare:workers';
import {withAppAccess} from '../../../server/app-access.js';
import {handleInvitations} from '../../../server/invitations-handler.js';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>withAppAccess(request,env,handleInvitations);
export const POST=(request:Request)=>withAppAccess(request,env,handleInvitations);
export const PATCH=(request:Request)=>withAppAccess(request,env,handleInvitations);
