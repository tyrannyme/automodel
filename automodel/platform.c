#ifndef _WIN32
#define _GNU_SOURCE
#endif
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#if defined(_WIN32)
#include <windows.h>
int32_t stdout_terminal(void) {
    DWORD mode;
    return GetConsoleMode(GetStdHandle(STD_OUTPUT_HANDLE), &mode) != 0;
}
uint64_t library_free(const char *path, size_t size) {
    if (size > INT_MAX || memchr(path, 0, size)) return 0;
    wchar_t *folder = calloc(size + 1, sizeof(*folder));
    if (!folder) return 0;
    ULARGE_INTEGER available = {0};
    if (MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, path, (int)size, folder, (int)size))
        GetDiskFreeSpaceExW(folder, &available, NULL, NULL);
    free(folder);
    return available.QuadPart;
}
int32_t library_clone(const char *a, size_t n, const char *b, size_t m, int32_t batch) { return 0; }
int32_t library_shares(const char *a, size_t n, const char *b, size_t m) { return 0; }
#else
#include <sys/statvfs.h>
#include <fcntl.h>
#include <unistd.h>
#ifdef __APPLE__
#include <sys/clonefile.h>
#include <sys/mount.h>
#include <errno.h>
#else
#include <sys/ioctl.h>
#include <linux/fs.h>
#endif
int32_t stdout_terminal(void) { return isatty(STDOUT_FILENO); }

uint64_t library_free(const char *path, size_t size) {
    struct statvfs info;
    char *folder = strndup(path, size);
    int ok = folder && !statvfs(folder, &info);
    free(folder);
    return ok ? (uint64_t)info.f_bavail * info.f_frsize : 0;
}

// Never truncate an existing file, even when falling back to an ordinary copy.
int32_t library_clone(const char *a, size_t n, const char *b, size_t m, int32_t batch) {
    if (memchr(a, 0, n) || memchr(b, 0, m)) return -1;
    char *from = strndup(a, n), *to = strndup(b, m);
    int in = from ? open(from, O_RDONLY|O_CLOEXEC|O_NOFOLLOW) : -1;
#ifdef __APPLE__
    int result = -1;
    if (in >= 0 && to) {
        if (!fclonefileat(in, AT_FDCWD, to, 0)) {
            int out = open(to, O_RDONLY|O_CLOEXEC|O_NOFOLLOW);
            if (out >= 0) {
                if (!fsync(out)) result = 1;
                if (close(out)) result = -1;
            }
            if (result < 0) unlink(to);
        } else if (errno == EXDEV || errno == ENOTSUP) result = 0;
    }
#else
    int out = in >= 0 && to ? open(to, O_WRONLY|O_CREAT|O_EXCL|O_CLOEXEC, 0600) : -1;
    int result = -1;
    if (out >= 0) {
        if (ioctl(out, FICLONE, in)) result = 0;
        else if (batch || !fsync(out)) result = 1;
        if (close(out)) result = -1;
        if (result != 1 && unlink(to)) result = -1;
    }
#endif
    if (in >= 0) close(in);
    free(from);
    free(to);
    return result;
}

// Whether a copy of this file in that folder would share its contents.
// It leaves nothing behind: on Linux the copy never has a name, and a Mac
// shares all files within one APFS volume.
int32_t library_shares(const char *a, size_t n, const char *b, size_t m) {
    char *from = strndup(a, n), *folder = strndup(b, m);
    int result = 0;
#ifdef __APPLE__
    struct statfs here, there;
    if (from && folder && !statfs(from, &here) && !statfs(folder, &there))
        result = !strcmp(here.f_fstypename, "apfs") && !memcmp(&here.f_fsid, &there.f_fsid, sizeof(here.f_fsid));
#else
    int in = from ? open(from, O_RDONLY|O_CLOEXEC|O_NOFOLLOW) : -1;
    int out = in >= 0 && folder ? open(folder, O_TMPFILE|O_RDWR|O_CLOEXEC, 0600) : -1;
    if (out >= 0) {
        result = !ioctl(out, FICLONE, in);
        close(out);
    }
    if (in >= 0) close(in);
#endif
    free(from);
    free(folder);
    return result;
}
#endif

// In a bulk import all reflinks are private until the entire staging
// volume has been flushed. Single-pack imports sync each clone instead.
int32_t library_flush(const char *path, size_t n) {
#ifdef __linux__
    char *folder = strndup(path, n);
    int fd = folder ? open(folder, O_DIRECTORY|O_RDONLY|O_CLOEXEC) : -1;
    free(folder);
    if (fd < 0) return -1;
    int result = syncfs(fd);
    if (close(fd)) return -1;
    return result;
#else
    return 0;
#endif
}

// Install a complete sibling directory without ever exposing a half-written
// folder. Filesystems without atomic replacement keep the previous folder.
#ifdef _WIN32
static wchar_t *folder_path(const char *path, size_t size) {
    if (size > INT_MAX || memchr(path, 0, size)) return NULL;
    wchar_t *wide = calloc(size + 1, sizeof(*wide));
    if (!wide || !MultiByteToWideChar(CP_UTF8, MB_ERR_INVALID_CHARS, path, (int)size, wide, (int)size)) {
        free(wide);
        return NULL;
    }
    for (size_t i = 0; wide[i]; ++i) if (wide[i] == L'/') wide[i] = L'\\';
    return wide;
}

int32_t library_put_folder(const char *a, size_t n, const char *b, size_t m, int32_t replace) {
    wchar_t *stage = folder_path(a, n), *dest = folder_path(b, m);
    int ok = 0;
    if (!stage || !dest) goto done;
    if (!replace) {
        ok = MoveFileExW(stage, dest, MOVEFILE_WRITE_THROUGH);
        goto done;
    }
    // Exchange the directories inside one NTFS transaction. The staging
    // name then holds the old set for the caller to discard.
    HMODULE lib = LoadLibraryExW(L"KtmW32.dll", NULL, LOAD_LIBRARY_SEARCH_SYSTEM32);
    if (lib) {
        typedef HANDLE (WINAPI *CreateTx)(LPSECURITY_ATTRIBUTES,LPGUID,DWORD,DWORD,DWORD,DWORD,LPWSTR);
        typedef BOOL (WINAPI *CommitTx)(HANDLE);
        CreateTx begin = (CreateTx)GetProcAddress(lib, "CreateTransaction");
        CommitTx commit = (CommitTx)GetProcAddress(lib, "CommitTransaction");
        wchar_t *temp = calloc(n + 6, sizeof(*temp));
        if (temp && begin && commit) {
            size_t length = wcslen(stage);
            memcpy(temp, stage, length * sizeof(*temp));
            memcpy(temp + length, L".old", sizeof(L".old"));
            HANDLE tx = begin(NULL, NULL, 0, 0, 0, 0, NULL);
            if (tx != INVALID_HANDLE_VALUE) {
                ok = MoveFileTransactedW(dest, temp, NULL, NULL, 0, tx) &&
                     MoveFileTransactedW(stage, dest, NULL, NULL, 0, tx) &&
                     MoveFileTransactedW(temp, stage, NULL, NULL, 0, tx) && commit(tx);
                CloseHandle(tx);
            }
        }
        free(temp);
        FreeLibrary(lib);
    }
done:
    free(stage);
    free(dest);
    return ok;
}
#else
#ifdef __APPLE__
#include <stdio.h>
#else
#include <sys/syscall.h>
#endif
int32_t library_put_folder(const char *a, size_t n, const char *b, size_t m, int32_t replace) {
    if (memchr(a, 0, n) || memchr(b, 0, m)) return 0;
    char *stage = strndup(a, n), *dest = strndup(b, m);
#ifdef __APPLE__
    int ok = stage && dest && !renamex_np(stage, dest, replace ? RENAME_SWAP : RENAME_EXCL);
#else
    int ok = stage && dest && !syscall(SYS_renameat2, AT_FDCWD, stage, AT_FDCWD, dest,
                                         replace ? RENAME_EXCHANGE : RENAME_NOREPLACE);
#endif
    free(stage);
    free(dest);
    return ok;
}
#endif
