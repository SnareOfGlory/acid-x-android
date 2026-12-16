cmake_minimum_required(VERSION 3.22.1)
project(acidxn C CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
get_filename_component(ROOT ${CMAKE_CURRENT_SOURCE_DIR}/../../../../.. ABSOLUTE)
set(E ${ROOT}/engine)

add_subdirectory(${ROOT}/third_party/oboe ${CMAKE_CURRENT_BINARY_DIR}/oboe)
add_subdirectory(${ROOT}/third_party/quickjs ${CMAKE_CURRENT_BINARY_DIR}/quickjs)

add_library(pffft STATIC ${E}/third_party/pffft/pffft.c ${E}/third_party/pffft/pffft_common.c)
target_include_directories(pffft PUBLIC ${E}/third_party/pffft)
target_compile_options(pffft PRIVATE -O3 -w)

add_library(acidxn SHARED
  acidn_jni.cpp
  ${ROOT}/core/jshost.cpp ${ROOT}/core/media.cpp
  ${E}/wan.cpp ${E}/nodes.cpp ${E}/procs.cpp ${E}/conv.cpp)
target_include_directories(acidxn PRIVATE ${E} ${ROOT}/core ${ROOT}/third_party/dr_libs)
target_compile_options(acidxn PRIVATE -O3 -Wall -Wno-unused-variable -Wno-unused-function -Wno-unused-private-field)
target_link_libraries(acidxn oboe quickjs pffft mediandk android log m)

# TRACE ACIDX-16K: the previous ARM64 library used 4 KiB LOAD alignment.
# SRC https://developer.android.com/guide/practices/page-sizes
# IMPL Keep NDK r27 while aligning the native library for 16 KiB devices.
target_link_options(acidxn PRIVATE
  "-Wl,-z,max-page-size=16384"
  "-Wl,-z,common-page-size=16384"
)
