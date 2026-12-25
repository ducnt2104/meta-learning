export type JoinMode = 'OPEN' | 'AUTO_JOIN' | 'APPROVAL' | 'APPROVAL_REQUIRED' | 'INVITE_ONLY';

export type CanonicalJoinMode = 'OPEN' | 'APPROVAL' | 'INVITE_ONLY';

export type MembershipStatus =
  | 'NONE'
  | 'MEMBER'
  | 'OWNER'
  | 'MODERATOR'
  | 'PENDING_APPROVAL'
  | 'PENDING_INVITEE'
  | 'BANNED';

export type MembershipTargetKind = 'CLASS' | 'CHAT_ROOM';

export type MembershipRequestDirection = 'INVITE' | 'REQUEST';

export type MembershipRequestStatus =
  | 'PENDING_INVITEE'
  | 'PENDING_APPROVAL'
  | 'ACCEPTED'
  | 'DECLINED'
  | 'EXPIRED'
  | 'REVOKED';

export type MembershipRequestAction = 'ACCEPT' | 'DECLINE' | 'REVOKE';

export type MembershipRequestScope = 'all' | 'incoming' | 'outgoing' | 'managed';

export interface MembershipRequestDoc {
  id: string;
  target_kind: MembershipTargetKind;
  target_id: string;
  target_name: string;
  inviter_id?: string | null;
  inviter_name?: string | null;
  user_id: string;
  user_name: string;
  direction: MembershipRequestDirection;
  status: MembershipRequestStatus;
  message?: string | null;
  decided_by?: string | null;
  created_at_ms: number;
  updated_at_ms: number;
  expires_at_ms: number;
}

export interface PublicClassItem {
  id: string;
  name: string;
  subject: string;
  grade: string;
  description: string;
  teacher_id: string;
  teacher_name: string;
  member_count: number;
  join_mode: JoinMode | string;
  is_public: boolean;
  created_at: string;
  my_membership_status: MembershipStatus;
}

export interface PublicStudyRoomItem {
  id: string;
  kind: 'study_room' | 'group' | string;
  name: string;
  subject: string;
  grade: string;
  description: string;
  owner_id?: string | null;
  owner_name?: string | null;
  member_count: number;
  join_mode: JoinMode | string;
  is_public: boolean;
  is_locked: boolean;
  slow_mode_sec: number;
  created_at?: string;
  my_membership_status: MembershipStatus;
}

export type RoomRole = 'OWNER' | 'MODERATOR' | 'MEMBER';

export type SlowModeSec = 0 | 5 | 15 | 60;

export type RestrictDurationPreset = '10m' | '1h' | '24h' | 'permanent' | 'clear';

export interface RoomBanEntry {
  user_id: string;
  full_name?: string | null;
  user_name?: string | null;
  username?: string | null;
  reason: string;
  banned_by: string;
  banned_at_ms: number;
}

export interface MemberRestrictionInfo {
  mute_chat: boolean;
  ban_images: boolean;
  ban_links: boolean;
  ban_exam_share: boolean;
  is_permanent: boolean;
  duration_preset?: string | null;
  muted_until_ms?: number | null;
  reason?: string | null;
}

export interface ChatRoomMember {
  user_id: string;
  username: string;
  full_name: string;
  avatar?: string | null;
  avatar_frame?: string | null;
  role: RoomRole;
  online?: boolean;
  restriction?: MemberRestrictionInfo | null;
}

export interface ChatRoomMembersResponse {
  channel_id?: string;
  my_role?: RoomRole | 'ADMIN' | string;
  members: ChatRoomMember[];
  banned_users?: RoomBanEntry[];
}

export interface RoomAuditLogEntry {
  id: string;
  channel_id?: string;
  target_id?: string;
  actor_id?: string;
  actor_name?: string;
  action: string;
  target_user_id?: string | null;
  target_user_name?: string | null;
  reason?: string | null;
  details?: Record<string, unknown> | null;
  created_at?: string;
  created_at_ms?: number;
}

export interface CreateChatRoomPayload {
  kind: 'group' | 'study_room' | 'dm';
  name: string;
  description?: string;
  subject?: string;
  grade?: string;
  is_public?: boolean;
  join_mode?: CanonicalJoinMode;
  invite_identifiers?: string[];
}

export interface UpdateChatRoomSettingsPayload {
  name?: string;
  description?: string;
  subject?: string;
  grade?: string;
  is_public?: boolean;
  join_mode?: CanonicalJoinMode;
  is_locked?: boolean;
  slow_mode_sec?: SlowModeSec;
}

export interface RestrictMemberPayload {
  user_id: string;
  duration: RestrictDurationPreset;
  mute_chat?: boolean;
  ban_images?: boolean;
  ban_links?: boolean;
  ban_exam_share?: boolean;
  reason?: string;
}

export interface UpdateRoomRolePayload {
  user_id: string;
  role?: 'MODERATOR' | 'MEMBER';
  action?: 'TRANSFER_OWNERSHIP';
}
