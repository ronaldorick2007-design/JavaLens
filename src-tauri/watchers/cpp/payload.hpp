#pragma once
#include <cstddef>
#include <cstdlib>
#include <type_traits>
#include <typeinfo>

// Called for every typed allocation. The tracer puts a breakpoint here and reads the arguments.
extern "C" __attribute__((noinline, visibility("default")))
void trace_allocation(const char* type, void* address, std::size_t size) noexcept {
    asm volatile("" : : "r"(type), "r"(address), "r"(size) : "memory");
}

// Called for every delete / delete[] / container free. The tracer reads the address.
extern "C" __attribute__((noinline, visibility("default")))
void trace_free(void* address) noexcept {
    asm volatile("" : : "r"(address) : "memory");
}

// Called by point(). The tracer puts a breakpoint here and reads (address, color).
// size = bytes of the thing pointed at (0 = unknown, matches any size).
extern "C" __attribute__((noinline, visibility("default")))
void trace_point(const void* address, std::size_t size, const char* color) noexcept {
    asm volatile("" : : "r"(address), "r"(size), "r"(color) : "memory");
}

// point(&x, "red")   point(node, "blue")   point(&arr[2], "green")   point(&mat[1][2], "orange")
// Everything that lives at that address is printed with "c": color in the NEXT snapshot only (no state kept).
inline __attribute__((noinline)) void point(const void* address, const char* color) noexcept {
    trace_point(address, 0, color);
}
// Typed version: remembers sizeof(T), so point(node) colors the whole Node and not just its first
// member, and point(&arr[0]) colors one element and not the whole array.
template<class T>
__attribute__((noinline)) void point(T* address, const char* color) noexcept {
    // void* has no size: 0 = match any size (sizeof(void) would not compile everywhere)
    trace_point(address, std::is_void<T>::value ? 0 : sizeof(std::conditional_t<std::is_void<T>::value, char, T>), color);
}

// Replaces the global operator delete: report the free, then really free.
void operator delete(void* p) noexcept {
    if (p) trace_free(p);
    std::free(p);
}

template<class T>
__attribute__((noinline)) T* __typed_stl_payload(void* raw, std::size_t bytes) noexcept {
    if (raw) trace_allocation(typeid(T).name(), raw, bytes);
    return static_cast<T*>(raw);
}

template<class T>
T* __typed_new(T* p, std::size_t bytes) noexcept {
    if (p) trace_allocation(typeid(T).name(), p, bytes);
    return p;
}
