import { storedUploadPath } from './upload.directory';

describe('stored upload path', () => {
  const previous = process.env.UPLOAD_DIRECTORY;

  afterEach(() => {
    if (previous === undefined) {
      delete process.env.UPLOAD_DIRECTORY;
    } else {
      process.env.UPLOAD_DIRECTORY = previous;
    }
  });

  it('maps the public /uploads path onto the upload directory', () => {
    process.env.UPLOAD_DIRECTORY = '/var/postiz/files';
    expect(storedUploadPath('/uploads/2026/12/15/photo.png')).toBe(
      '/var/postiz/files/2026/12/15/photo.png'
    );
  });

  it('keeps a file that is already inside the upload directory', () => {
    process.env.UPLOAD_DIRECTORY = '/var/postiz/files';
    expect(storedUploadPath('/var/postiz/files/2026/photo.png')).toBe(
      '/var/postiz/files/2026/photo.png'
    );
  });

  it('rejects a path that leaves the upload directory', () => {
    process.env.UPLOAD_DIRECTORY = '/var/postiz/files';
    expect(storedUploadPath('/uploads/../../etc/passwd')).toBe('');
    expect(storedUploadPath('/etc/passwd')).toBe('');
  });
});
