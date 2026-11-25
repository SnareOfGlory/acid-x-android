cmake_minimum_required(VERSION 3.22.1)
project(acidx C CXX)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

# repository root: android/app/src/main/cpp -> ../../../../..
get_filename_component(ROOT ${CMAKE_CURRENT_SOURCE_DIR}/../../../../.. ABSOLUTE)
set(E ${ROOT}/engine)

add_subdirectory(${ROOT}/third_party/oboe ${CMAKE_CURRENT_BINARY_DIR}/oboe)

add_library(pffft STATIC ${E}/third_party/pffft/pffft.c ${E}/third_party/pffft/pffft_common.c)
target_include_directories(pffft PUBLIC ${E}/third_party/pffft)
target_compile_options(pffft PRIVATE -O3 -w)

add_library(acidx SHARED
  acid_jni.cpp
  ${E}/wan.cpp ${E}/nodes.cpp ${E}/procs.cpp ${E}/conv.cpp)
target_include_directories(acidx PRIVATE ${E})
target_compile_options(acidx PRIVATE -O3 -Wall -Wno-unused-variable -Wno-unused-function -Wno-unused-private-field)
target_link_libraries(acidx oboe pffft android log m)
