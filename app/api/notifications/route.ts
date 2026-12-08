import {withAppAccess} from '../../../server/app-access.js';
import {env} from 'cloudflare:workers';
import {handleNotifications} from '../../../server/notifications-handler.js';
export const dynamic='force-dynamic';
export const GET=(request:Request)=>withAppAccess(request,env,handleNotifications);
export const PATCH=(request:Request)=>withAppAccess(request,env,handleNotifications);
