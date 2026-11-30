import { UserStatus } from "../constants/enums/user.enums";
import { UserModel } from "../models/user.model";

export class UserRepository {
  async findActiveById(id: string) {
    return UserModel.findById(id).lean();
  }

  async findByEmailWithPassword(email: string) {
    return UserModel.findOne({ email }).select("+passwordHash");
  }

  async findByEmail(email: string) {
    return UserModel.findOne({ email }).select("_id").lean();
  }

  async createOperator(data: {
    name: string;
    email: string;
    passwordHash: string;
    status?: UserStatus;
  }) {
    return UserModel.create({
      name: data.name,
      email: data.email,
      passwordHash: data.passwordHash,
      status: data.status ?? UserStatus.ACTIVE,
    });
  }
}

export const userRepository = new UserRepository();
