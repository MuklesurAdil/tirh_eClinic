process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.DATABASE_URL?.includes('eclinic_test')
    ? process.env.DATABASE_URL
    : 'postgresql://eclinic:eclinic@localhost:5432/eclinic_test';
process.env.JWT_ACCESS_SECRET = 'test-access-secret-0123456789';
process.env.OTP_PEPPER = 'test-otp-pepper-0123456789';
process.env.ENCRYPTION_KEY = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
process.env.CORS_ORIGIN = 'http://localhost:3000';
process.env.OTP_DEBUG = 'false';
process.env.PORT = '3001';
process.env.STORAGE_DRIVER = 'local';
process.env.STORAGE_LOCAL_DIR = '/tmp/eclinic-test-storage';
process.env.API_PUBLIC_URL = 'http://localhost:3001';
process.env.VIDEO_DRIVER = 'mock';
process.env.WEB_PUBLIC_URL = 'http://localhost:3000';
