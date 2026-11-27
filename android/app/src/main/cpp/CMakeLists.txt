cmake_minimum_required(VERSION 3.22.1)
project(orcamento_node)

add_library(nodejs SHARED IMPORTED)
set_target_properties(nodejs PROPERTIES
    IMPORTED_LOCATION "${CMAKE_CURRENT_SOURCE_DIR}/../jniLibs/${ANDROID_ABI}/libnode.so"
)

add_library(native-lib SHARED native-lib.cpp)

target_include_directories(native-lib PRIVATE
    "${CMAKE_CURRENT_SOURCE_DIR}/include/node"
)

find_library(log_lib log)
find_library(cxx_shared_lib c++_shared)

target_link_libraries(native-lib nodejs ${log_lib} ${cxx_shared_lib})
