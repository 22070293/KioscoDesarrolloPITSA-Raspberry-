import { redirect } from '@sveltejs/kit';

export const load = async ({ cookies }) => {
	const authCookie = cookies.get('panel_auth');
	if (authCookie !== '1') {
		throw redirect(302, '/login');
	}
};
