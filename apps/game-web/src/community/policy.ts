/** 모임 가입 정책의 순수 모델. 실제 권한과 저장은 서버에서도 검증해야 한다. */
export type Visibility = 'public' | 'private';
export type Membership = 'none' | 'pending' | 'member' | 'rejected' | 'left';
export type CommunityAction = 'request' | 'accept-invite' | 'approve' | 'reject' | 'leave';

export function membershipTransition(current: Membership, action: CommunityAction, options: { visibility: Visibility; isAdmin?: boolean }): Membership {
  if (action === 'request' || action === 'accept-invite') {
    if (action === 'request' && options.visibility === 'private') throw new Error('INVITE_REQUIRED');
    if (current === 'member') throw new Error('ALREADY_MEMBER');
    if (current === 'pending') throw new Error('ALREADY_PENDING');
    return 'pending';
  }
  if (action === 'approve' || action === 'reject') {
    if (!options.isAdmin) throw new Error('ADMIN_REQUIRED');
    if (current !== 'pending') throw new Error('NOT_PENDING');
    return action === 'approve' ? 'member' : 'rejected';
  }
  if (current !== 'member' && current !== 'pending') throw new Error('NOT_JOINED');
  return 'left';
}
