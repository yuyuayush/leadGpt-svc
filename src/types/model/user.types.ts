import { Types } from "mongoose";
import { UserStatus } from "../../constants/enums/user.enums";

export interface IUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  status: UserStatus;
  lastLoginAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface JwtPayload {
  sub: string;
  email: string;
  type?: "access" | "refresh";
}

export interface LoginResult {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    name: string;
    email: string;
    status: UserStatus;
    lastLoginAt?: Date;
  };
}
